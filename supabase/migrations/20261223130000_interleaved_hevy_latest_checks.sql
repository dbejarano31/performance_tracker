-- Frequent newest-page checks must not wait for or overwrite the historical scan cursor.
alter table private.hevy_sync_state
 add column leased_page integer,
 add column latest_only_lease boolean not null default false,
 add column last_latest_check_at timestamptz,
 add column last_scan_at timestamptz;

create or replace function public.hevy_claim_sync(p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.provider_connections; s private.hevy_sync_state; k private.provider_credentials; token uuid; page integer; latest_only boolean;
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
 -- A daily inventory scan and the frequent newest-page check share one exclusive lease.
 if c.backfill_scan_complete and coalesce(s.last_scan_at,c.last_successful_sync_at,'-infinity') <= now()-interval '1 day' then
   update public.provider_connections set backfill_next_page=1,backfill_scan_complete=false where id=c.id returning * into c;
 end if;
 latest_only:= (c.backfill_scan_complete or c.backfill_next_page<>1)
   and coalesce(s.last_latest_check_at,'-infinity') <= now()-interval '10 minutes';
 if c.backfill_scan_complete and not latest_only then return jsonb_build_object('status','scan_complete'); end if;
 page:=case when latest_only then 1 else c.backfill_next_page end;
 select * into k from private.provider_credentials where connection_id=c.id and generation=c.generation;
 if not found then return jsonb_build_object('status','needs_reconnect'); end if;
 token:=gen_random_uuid();
 update private.hevy_sync_state set lease_id=token,lease_expires_at=now()+interval '3 minutes',leased_page=page,latest_only_lease=latest_only where connection_id=c.id;
 update public.provider_connections set last_attempt_at=now() where id=c.id;
 return jsonb_build_object('status','claimed','user_id',p_user,'connection_id',c.id,'generation',c.generation,
 'lease_id',token,'page',page,'cutoff',c.backfill_start_at,'ciphertext',k.ciphertext,'expires_at',k.expires_at,'subject',c.provider_subject_id,
 'known_ids',(select coalesce(jsonb_agg(provider_workout_id),'[]') from public.workouts where connection_id=c.id));
end $$;


-- Label the provisional mapping accurately; suppress source-bearing DB error details.
create or replace function public.hevy_commit_page(p_user uuid,p_connection uuid,p_generation bigint,p_lease uuid,p_page integer,p_complete boolean,p_workouts jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare lease private.hevy_sync_state; w jsonb; e jsonb; s jsonb; wid uuid; eid uuid; cid uuid;
begin
 if not private.sync_is_current(p_user,p_connection,p_generation,p_lease) then return false; end if;
 select * into lease from private.hevy_sync_state where connection_id=p_connection;
 -- Existing in-flight scan leases created before the migration have no leased_page.
 if coalesce(lease.leased_page,(select backfill_next_page from public.provider_connections where id=p_connection))<>p_page then return false; end if;
 if not lease.latest_only_lease and (select backfill_next_page from public.provider_connections where id=p_connection)<>p_page then return false; end if;
 if jsonb_typeof(p_workouts)<>'array' or jsonb_array_length(p_workouts)>10 then raise exception 'invalid page' using errcode='22023'; end if;
 for w in select value from jsonb_array_elements(p_workouts) loop
   if (w->>'started_at')::timestamptz<(select backfill_start_at from public.provider_connections where id=p_connection)
     and not exists(select 1 from public.workouts where connection_id=p_connection and provider_workout_id=w->>'source_id') then continue; end if;
   insert into public.workouts(user_id,connection_id,provider_workout_id,name,notes,started_at,ended_at,source_updated_at,mapping_version,imported_at)
   values(p_user,p_connection,w->>'source_id',w->>'name',w->>'notes',(w->>'started_at')::timestamptz,(w->>'ended_at')::timestamptz,(w->>'updated_at')::timestamptz,'hevy-openapi-v1',now())
   on conflict(user_id,connection_id,provider_workout_id) do update set name=excluded.name,notes=excluded.notes,started_at=excluded.started_at,ended_at=excluded.ended_at,source_updated_at=excluded.source_updated_at,imported_at=excluded.imported_at
   returning id into wid;
   delete from public.workout_exercises where workout_id=wid;
   for e in select value from jsonb_array_elements(w->'exercises') loop
     insert into public.exercise_catalog(user_id,connection_id,provider_template_id,label,provider_type,mapping_version)
     values(p_user,p_connection,e->>'source_id',e->>'name',e->>'provider_type','hevy-openapi-v1')
     on conflict(user_id,connection_id,provider_template_id) do update set label=excluded.label,provider_type=excluded.provider_type returning id into cid;
     insert into public.workout_exercises(user_id,connection_id,workout_id,catalog_id,source_position,name,notes)
     values(p_user,p_connection,wid,cid,(e->>'position')::integer,e->>'name',e->>'notes') returning id into eid;
     for s in select value from jsonb_array_elements(e->'sets') loop
       insert into public.workout_sets(user_id,exercise_id,source_position,source_type,repetitions,source_load_kg,duration_seconds,distance_meters,recorded_effort,load_semantics,mapping_version)
       values(p_user,eid,(s->>'position')::integer,s->>'type',(s->>'reps')::integer,(s->>'load_kg')::numeric,(s->>'duration_seconds')::numeric,(s->>'distance_meters')::numeric,(s->>'rpe')::numeric,'unknown','hevy-openapi-v1');
     end loop;
   end loop;
 end loop;
 if lease.latest_only_lease then
   update public.provider_connections set last_successful_sync_at=now(),is_partial=true,last_error_code=null where id=p_connection;
 else
   update public.provider_connections set backfill_next_page=p_page+1,backfill_scan_complete=p_complete,
     last_successful_sync_at=case when p_complete or p_page=1 then now() else last_successful_sync_at end,
     is_partial=true,last_error_code=null where id=p_connection;
 end if;
 update private.hevy_sync_state set lease_id=null,lease_expires_at=null,leased_page=null,latest_only_lease=false,
   last_latest_check_at=case when p_page=1 then now() else last_latest_check_at end,
   last_scan_at=case when p_complete and not lease.latest_only_lease then now() else last_scan_at end
 where connection_id=p_connection;
 return true;
exception when others then
 -- Sanitize provider content from constraint-error details while rolling back this page.
 raise exception 'import transaction rejected' using errcode='22023';
end $$;

