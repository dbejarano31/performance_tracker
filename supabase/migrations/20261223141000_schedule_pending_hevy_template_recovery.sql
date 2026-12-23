-- Recover a bounded batch of missing classifications even when the workout scan is idle.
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
   and (coalesce(s.last_latest_check_at,'-infinity') <= now()-interval '10 minutes'
     or (c.backfill_scan_complete and exists(
       select 1 from public.exercise_catalog ec where ec.user_id=p_user and ec.connection_id=c.id
         and ec.provider_type is null and (ec.metadata_checked_at is null or ec.metadata_checked_at < now()-interval '1 day')
     )));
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


