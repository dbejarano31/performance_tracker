-- A new authorization must not restart a connection while cleanup is pending.
create or replace function public.hevy_begin_oauth(p_user uuid,p_digest text)
returns table(connection_id uuid,generation bigint) language plpgsql security definer set search_path='' as $$
declare c public.provider_connections;
begin
 if not private.is_enrolled(p_user) then raise exception 'access not granted' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,0));
 select * into c from public.provider_connections where user_id=p_user and provider='hevy' and connection_status<>'disconnected' for update;
 if found and c.connection_status='disconnecting' then
   raise exception 'connection cleanup pending' using errcode='55000';
 end if;
 if not found then
   insert into public.provider_connections(user_id,provider,backfill_start_at)
   values(p_user,'hevy',now()-interval '90 days') returning * into c;
 else
   update public.provider_connections set generation=provider_connections.generation+1,connection_status='pending'
   where id=c.id returning * into c;
 end if;
 delete from private.hevy_oauth_attempts where user_id=p_user or expires_at<=now();
 delete from private.provider_credentials where provider_credentials.connection_id=c.id;
 insert into private.hevy_oauth_attempts values(p_digest,p_user,c.id,c.generation,now()+interval '10 minutes');
 return query select c.id,c.generation;
end $$;

