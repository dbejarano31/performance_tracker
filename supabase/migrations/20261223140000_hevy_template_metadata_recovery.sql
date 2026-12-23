-- Recover missing source exercise classifications without widening provider scopes or dropping known metadata.
alter table public.exercise_catalog add column metadata_checked_at timestamptz;

create function public.hevy_pending_templates(p_user uuid,p_connection uuid,p_generation bigint,p_lease uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not private.sync_is_current(p_user,p_connection,p_generation,p_lease)
   or not exists(select 1 from public.provider_connections where id=p_connection and user_id=p_user and granted_scopes @> array['read-workout','read-exercise']) then
   raise exception 'access not granted' using errcode='42501';
 end if;
 return (select coalesce(jsonb_agg(provider_template_id),'[]') from (
   select c.provider_template_id
   from public.exercise_catalog c
   where c.user_id=p_user and c.connection_id=p_connection and c.provider_type is null
     and (c.metadata_checked_at is null or c.metadata_checked_at < now()-interval '1 day')
   order by (select max(w.started_at) from public.workout_exercises e join public.workouts w on w.id=e.workout_id and w.user_id=e.user_id and w.connection_id=e.connection_id
             where e.catalog_id=c.id and e.user_id=c.user_id and e.connection_id=c.connection_id) desc nulls last,
            c.id
   limit 10
 ) candidates);
end $$;

create function public.hevy_apply_template_lookups(p_user uuid,p_connection uuid,p_generation bigint,p_lease uuid,p_lookups jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare item jsonb;
begin
 if not private.sync_is_current(p_user,p_connection,p_generation,p_lease)
   or not exists(select 1 from public.provider_connections where id=p_connection and user_id=p_user and granted_scopes @> array['read-workout','read-exercise']) then return false; end if;
 if jsonb_typeof(p_lookups)<>'array' or jsonb_array_length(p_lookups)>10 then raise exception 'invalid lookup batch' using errcode='22023'; end if;
 for item in select value from jsonb_array_elements(p_lookups) loop
   if jsonb_typeof(item)<>'object' or coalesce(length(item->>'id'),0) not between 1 and 200
     or (item->>'type' is not null and length(item->>'type') not between 1 and 100) then
     raise exception 'invalid lookup' using errcode='22023';
   end if;
   update public.exercise_catalog set metadata_checked_at=now(),provider_type=coalesce(item->>'type',provider_type)
   where user_id=p_user and connection_id=p_connection and provider_template_id=item->>'id';
 end loop;
 return true;
end $$;
revoke all on function public.hevy_pending_templates(uuid,uuid,bigint,uuid),public.hevy_apply_template_lookups(uuid,uuid,bigint,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.hevy_pending_templates(uuid,uuid,bigint,uuid),public.hevy_apply_template_lookups(uuid,uuid,bigint,uuid,jsonb) to service_role;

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
     on conflict(user_id,connection_id,provider_template_id) do update set label=excluded.label,provider_type=coalesce(excluded.provider_type,public.exercise_catalog.provider_type) returning id into cid;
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

