-- Bounded local-only import. Scan completion is not reconciliation/complete coverage.
alter table public.provider_connections add column backfill_next_page integer not null default 1;
alter table public.provider_connections add column backfill_scan_complete boolean not null default false;
alter table public.workout_sets add column source_load_kg numeric;
alter table public.exercise_catalog add column provider_type text;
create table private.hevy_sync_state (
 user_id uuid not null, connection_id uuid primary key,
 lease_id uuid,lease_expires_at timestamptz,refresh_pending boolean not null default false,
 next_allowed_at timestamptz not null default now(),
 foreign key(user_id,connection_id) references public.provider_connections(user_id,id) on delete cascade
);
alter table private.hevy_sync_state enable row level security;
revoke all on private.hevy_sync_state from public,anon,authenticated;

create function public.hevy_finish_oauth(p_user uuid,p_connection uuid,p_generation bigint,p_subject text,p_ciphertext text,p_expires timestamptz,p_scopes text[])
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not p_scopes @> array['read-workout','read-exercise'] or not p_scopes <@ array['read-workout','read-exercise','read-routine','read-body-measurement','read-profile'] then
 raise exception 'unsupported scopes' using errcode='22023'; end if;
 if not public.hevy_finish_oauth(p_user,p_connection,p_generation,p_subject,p_ciphertext,p_expires) then return false; end if;
 update public.provider_connections set granted_scopes=p_scopes where id=p_connection;
 return true;
end $$;

create function public.hevy_claim_sync(p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.provider_connections; s private.hevy_sync_state; k private.provider_credentials; token uuid;
begin
 if not private.is_enrolled(p_user) then raise exception 'access not granted' using errcode='42501'; end if;
 select * into c from public.provider_connections where user_id=p_user and provider='hevy' and connection_status='connected' for update;
 if not found then return jsonb_build_object('status','not_connected'); end if;
 insert into private.hevy_sync_state(user_id,connection_id) values(p_user,c.id) on conflict do nothing;
 select * into s from private.hevy_sync_state where connection_id=c.id for update;
 if s.lease_expires_at>now() then return jsonb_build_object('status','busy'); end if;
 if s.next_allowed_at>now() then return jsonb_build_object('status','rate_limited'); end if;
 if s.refresh_pending then
   delete from private.provider_credentials where connection_id=c.id;
   update public.provider_connections set connection_status='needs_reconnect',last_error_code='refresh_uncertain' where id=c.id;
   return jsonb_build_object('status','needs_reconnect');
 end if;
 if c.backfill_scan_complete then return jsonb_build_object('status','scan_complete'); end if;
 select * into k from private.provider_credentials where connection_id=c.id and generation=c.generation;
 if not found then return jsonb_build_object('status','needs_reconnect'); end if;
 token:=gen_random_uuid();
 update private.hevy_sync_state set lease_id=token,lease_expires_at=now()+interval '3 minutes' where connection_id=c.id;
 update public.provider_connections set last_attempt_at=now() where id=c.id;
 return jsonb_build_object('status','claimed','user_id',p_user,'connection_id',c.id,'generation',c.generation,
 'lease_id',token,'page',c.backfill_next_page,'cutoff',c.backfill_start_at,'ciphertext',k.ciphertext,'expires_at',k.expires_at,'subject',c.provider_subject_id,
 'known_ids',(select coalesce(jsonb_agg(provider_workout_id),'[]') from public.workouts where connection_id=c.id));
end $$;

create function private.sync_is_current(p_user uuid,p_connection uuid,p_generation bigint,p_lease uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.provider_connections where id=p_connection and user_id=p_user and generation=p_generation and connection_status='connected' for update;
 if not found or not private.is_enrolled(p_user) then return false; end if;
 perform 1 from private.hevy_sync_state where connection_id=p_connection and lease_id=p_lease and lease_expires_at>now() for update;
 return found;
end $$;
revoke all on function private.sync_is_current(uuid,uuid,bigint,uuid) from public,anon,authenticated;

create function public.hevy_mark_refresh(p_user uuid,p_connection uuid,p_generation bigint,p_lease uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not private.sync_is_current(p_user,p_connection,p_generation,p_lease) then return false; end if;
 update private.hevy_sync_state set refresh_pending=true where connection_id=p_connection;
 return true;
end $$;
create function public.hevy_save_refresh(p_user uuid,p_connection uuid,p_generation bigint,p_lease uuid,p_ciphertext text,p_expires timestamptz) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not private.sync_is_current(p_user,p_connection,p_generation,p_lease) or p_expires<=now() then return false; end if;
 update private.provider_credentials set ciphertext=p_ciphertext,expires_at=p_expires where connection_id=p_connection and generation=p_generation;
 if not found then return false; end if;
 update private.hevy_sync_state set refresh_pending=false where connection_id=p_connection;
 return true;
end $$;

create function public.hevy_commit_page(p_user uuid,p_connection uuid,p_generation bigint,p_lease uuid,p_page integer,p_complete boolean,p_workouts jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare w jsonb; e jsonb; s jsonb; wid uuid; eid uuid; cid uuid;
begin
 if not private.sync_is_current(p_user,p_connection,p_generation,p_lease) then return false; end if;
 if (select backfill_next_page from public.provider_connections where id=p_connection)<>p_page then return false; end if;
 if jsonb_typeof(p_workouts)<>'array' or jsonb_array_length(p_workouts)>10 then raise exception 'invalid page' using errcode='22023'; end if;
 for w in select value from jsonb_array_elements(p_workouts) loop
   if (w->>'started_at')::timestamptz<(select backfill_start_at from public.provider_connections where id=p_connection)
     and not exists(select 1 from public.workouts where connection_id=p_connection and provider_workout_id=w->>'source_id') then continue; end if;
   insert into public.workouts(user_id,connection_id,provider_workout_id,name,notes,started_at,ended_at,source_updated_at,mapping_version,imported_at)
   values(p_user,p_connection,w->>'source_id',w->>'name',w->>'notes',(w->>'started_at')::timestamptz,(w->>'ended_at')::timestamptz,(w->>'updated_at')::timestamptz,'hevy-observed-v1',now())
   on conflict(user_id,connection_id,provider_workout_id) do update set name=excluded.name,notes=excluded.notes,started_at=excluded.started_at,ended_at=excluded.ended_at,source_updated_at=excluded.source_updated_at,imported_at=excluded.imported_at
   returning id into wid;
   delete from public.workout_exercises where workout_id=wid;
   for e in select value from jsonb_array_elements(w->'exercises') loop
     insert into public.exercise_catalog(user_id,connection_id,provider_template_id,label,provider_type,mapping_version)
     values(p_user,p_connection,e->>'source_id',e->>'name',e->>'provider_type','hevy-observed-v1')
     on conflict(user_id,connection_id,provider_template_id) do update set label=excluded.label,provider_type=excluded.provider_type returning id into cid;
     insert into public.workout_exercises(user_id,connection_id,workout_id,catalog_id,source_position,name,notes)
     values(p_user,p_connection,wid,cid,(e->>'position')::integer,e->>'name',e->>'notes') returning id into eid;
     for s in select value from jsonb_array_elements(e->'sets') loop
       insert into public.workout_sets(user_id,exercise_id,source_position,source_type,repetitions,source_load_kg,duration_seconds,distance_meters,recorded_effort,load_semantics,mapping_version)
       values(p_user,eid,(s->>'position')::integer,s->>'type',(s->>'reps')::integer,(s->>'load_kg')::numeric,(s->>'duration_seconds')::numeric,(s->>'distance_meters')::numeric,(s->>'rpe')::numeric,'unknown','hevy-observed-v1');
     end loop;
   end loop;
 end loop;
 update public.provider_connections set backfill_next_page=p_page+1,backfill_scan_complete=p_complete,
 last_successful_sync_at=case when p_complete then now() else last_successful_sync_at end,
 is_partial=true,last_error_code=null where id=p_connection;
 update private.hevy_sync_state set lease_id=null,lease_expires_at=null where connection_id=p_connection;
 return true;
end $$;

create function public.hevy_fail_sync(p_user uuid,p_connection uuid,p_generation bigint,p_lease uuid,p_code text,p_purge boolean,p_reconnect boolean,p_retry integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.sync_is_current(p_user,p_connection,p_generation,p_lease) then return; end if;
 if p_code not in ('provider_unavailable','rate_limited','unsupported_schema','refresh_uncertain','authorization_ended') then raise exception 'invalid error code'; end if;
 if p_purge or p_reconnect then delete from private.provider_credentials where connection_id=p_connection; end if;
 if p_purge then
   delete from public.workouts where connection_id=p_connection;
   delete from public.exercise_catalog where connection_id=p_connection;
 end if;
 update public.provider_connections set connection_status=case when p_reconnect then 'needs_reconnect' else connection_status end,last_error_code=p_code,is_partial=true where id=p_connection;
 update private.hevy_sync_state set lease_id=null,lease_expires_at=null,next_allowed_at=now()+make_interval(secs=>greatest(10,least(coalesce(p_retry,10),86400))) where connection_id=p_connection;
end $$;

revoke all on function public.hevy_finish_oauth(uuid,uuid,bigint,text,text,timestamptz,text[]),public.hevy_claim_sync(uuid),public.hevy_mark_refresh(uuid,uuid,bigint,uuid),public.hevy_save_refresh(uuid,uuid,bigint,uuid,text,timestamptz),public.hevy_commit_page(uuid,uuid,bigint,uuid,integer,boolean,jsonb),public.hevy_fail_sync(uuid,uuid,bigint,uuid,text,boolean,boolean,integer) from public,anon,authenticated;
grant execute on function public.hevy_finish_oauth(uuid,uuid,bigint,text,text,timestamptz,text[]),public.hevy_claim_sync(uuid),public.hevy_mark_refresh(uuid,uuid,bigint,uuid),public.hevy_save_refresh(uuid,uuid,bigint,uuid,text,timestamptz),public.hevy_commit_page(uuid,uuid,bigint,uuid,integer,boolean,jsonb),public.hevy_fail_sync(uuid,uuid,bigint,uuid,text,boolean,boolean,integer) to service_role;
