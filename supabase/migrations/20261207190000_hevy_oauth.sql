-- Secret material stays outside exposed schemas. All privileged RPCs recheck enrollment.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table private.hevy_oauth_attempts (
  state_digest text primary key check (length(state_digest)=64),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  connection_id uuid not null,
  generation bigint not null,
  expires_at timestamptz not null,
  foreign key (user_id,connection_id) references public.provider_connections(user_id,id) on delete cascade
);
create table private.provider_credentials (
  user_id uuid not null,
  connection_id uuid primary key,
  generation bigint not null,
  ciphertext text not null,
  key_version text not null,
  expires_at timestamptz not null,
  foreign key (user_id,connection_id) references public.provider_connections(user_id,id) on delete cascade
);
alter table private.hevy_oauth_attempts enable row level security;
alter table private.provider_credentials enable row level security;
revoke all on all tables in schema private from public,anon,authenticated;

create function private.is_enrolled(p_user uuid) returns boolean language sql stable
security definer set search_path='' as $$
 select exists(select 1 from auth.users u join public.authorized_emails i
 on i.email=lower(btrim(u.email)) where u.id=p_user and u.email_confirmed_at is not null and i.active);
$$;
revoke all on function private.is_enrolled(uuid) from public,anon,authenticated;

create function public.hevy_begin_oauth(p_user uuid,p_digest text)
returns table(connection_id uuid,generation bigint) language plpgsql security definer set search_path='' as $$
declare c public.provider_connections;
begin
 if not private.is_enrolled(p_user) then raise exception 'access not granted' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,0));
 select * into c from public.provider_connections where user_id=p_user and provider='hevy' and connection_status<>'disconnected' for update;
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

create function public.hevy_consume_oauth(p_digest text)
returns table(user_id uuid,connection_id uuid,generation bigint) language plpgsql security definer set search_path='' as $$
declare attempt private.hevy_oauth_attempts;
begin
 delete from private.hevy_oauth_attempts where state_digest=p_digest returning * into attempt;
 if not found or attempt.expires_at<=now() then return; end if;
 perform 1 from public.provider_connections c where c.id=attempt.connection_id and c.user_id=attempt.user_id
 and c.generation=attempt.generation and c.connection_status='pending' for update;
 if not found or not private.is_enrolled(attempt.user_id) then return; end if;
 return query select attempt.user_id,attempt.connection_id,attempt.generation;
end $$;

create function public.hevy_finish_oauth(p_user uuid,p_connection uuid,p_generation bigint,p_subject text,p_ciphertext text,p_expires timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.provider_connections where id=p_connection and user_id=p_user and generation=p_generation and connection_status='pending'
 and (provider_subject_id is null or provider_subject_id=p_subject) for update;
 if not found or not private.is_enrolled(p_user) then return false; end if;
 if nullif(p_subject,'') is null or nullif(p_ciphertext,'') is null or p_expires<=now() then
   raise exception 'invalid credential envelope' using errcode='22023';
 end if;
 insert into private.provider_credentials(user_id,connection_id,generation,ciphertext,key_version,expires_at)
 values(p_user,p_connection,p_generation,p_ciphertext,'v1',p_expires);
 update public.provider_connections set provider_subject_id=p_subject,connection_status='connected',
 granted_scopes=array['read-workout','read-exercise'],last_error_code=null where id=p_connection;
 return true;
end $$;

create function public.hevy_fail_oauth(p_user uuid,p_connection uuid,p_generation bigint)
returns void language sql security definer set search_path='' as $$
 update public.provider_connections set connection_status='needs_reconnect',last_error_code='oauth_failed'
 where id=p_connection and user_id=p_user and generation=p_generation and connection_status='pending'
 and private.is_enrolled(p_user);
$$;

-- Local live enrollment is checked inside the same transaction as invalidation.
-- Complete backup/upstream revocation workflows remain T8; no browser endpoint exposes this yet.
create function public.hevy_invalidate_connection(p_user uuid,p_connection uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not private.is_enrolled(p_user) then raise exception 'access not granted' using errcode='42501'; end if;
 update public.provider_connections set generation=generation+1,connection_status='disconnecting'
 where id=p_connection and user_id=p_user and connection_status<>'disconnected';
 if not found then return false; end if;
 delete from private.hevy_oauth_attempts where connection_id=p_connection;
 delete from private.provider_credentials where connection_id=p_connection;
 return true;
end $$;

revoke all on function public.hevy_begin_oauth(uuid,text), public.hevy_consume_oauth(text),
 public.hevy_finish_oauth(uuid,uuid,bigint,text,text,timestamptz), public.hevy_fail_oauth(uuid,uuid,bigint),
 public.hevy_invalidate_connection(uuid,uuid) from public,anon,authenticated;
grant execute on function public.hevy_begin_oauth(uuid,text), public.hevy_consume_oauth(text),
 public.hevy_finish_oauth(uuid,uuid,bigint,text,text,timestamptz), public.hevy_fail_oauth(uuid,uuid,bigint),
 public.hevy_invalidate_connection(uuid,uuid) to service_role;
