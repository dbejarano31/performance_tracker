-- Additive local foundation. Provider mappings remain provisional until G1.
alter table public.profiles rename column id to user_id;
alter table public.profiles add column display_name text;
alter table public.authorized_emails add constraint normalized_invite_email
  check (email = lower(btrim(email)));

-- Trust the persisted Auth identity rather than a stale JWT email claim.
create or replace function public.is_invited()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join public.authorized_emails i
      on i.email = lower(btrim(u.email))
    where u.id = auth.uid() and u.email_confirmed_at is not null and i.active
  );
$$;
create or replace function public.activate_profile()
returns public.profiles language plpgsql security definer set search_path = '' as $$
declare result public.profiles;
begin
  if auth.uid() is null or not public.is_invited() then
    raise exception 'access not granted' using errcode = '42501';
  end if;
  insert into public.profiles (user_id) values (auth.uid())
    on conflict (user_id) do update set updated_at = now() returning * into result;
  return result;
end;
$$;
drop policy "profiles are readable by their owner" on public.profiles;
drop policy "profiles are updated by their owner" on public.profiles;
revoke all on public.authorized_emails from anon, authenticated;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, timezone, preferred_unit_system) on public.profiles to authenticated;
create policy profile_read on public.profiles for select to authenticated
  using (user_id = auth.uid() and public.is_invited());
create policy profile_settings on public.profiles for update to authenticated
  using (user_id = auth.uid() and public.is_invited())
  with check (user_id = auth.uid() and public.is_invited());

create table public.provider_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  provider text not null check (provider = 'hevy'),
  provider_subject_id text,
  connection_status text not null default 'pending'
    check (connection_status in ('pending','connected','needs_reconnect','disconnecting','disconnected')),
  granted_scopes text[] not null default '{}',
  generation bigint not null default 1 check (generation > 0),
  connected_at timestamptz not null default now(),
  backfill_start_at timestamptz not null,
  backfill_complete boolean not null default false,
  last_attempt_at timestamptz,
  last_successful_sync_at timestamptz,
  last_successful_reconciliation_at timestamptz,
  is_partial boolean not null default true,
  last_error_code text,
  unique (user_id, id)
);
create unique index one_active_provider on public.provider_connections(user_id, provider)
  where connection_status <> 'disconnected';

create table public.exercise_catalog (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  connection_id uuid not null,
  provider_template_id text not null,
  label text not null,
  load_semantics text not null default 'unknown'
    check (load_semantics in ('external','bodyweight','assisted','unknown')),
  mapping_version text not null,
  unique (user_id, connection_id, id),
  unique (user_id, connection_id, provider_template_id),
  foreign key (user_id, connection_id) references public.provider_connections(user_id, id) on delete cascade
);
create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  connection_id uuid not null,
  provider_workout_id text not null,
  name text not null,
  notes text,
  started_at timestamptz not null,
  ended_at timestamptz,
  duration_seconds numeric check (duration_seconds >= 0),
  source_timezone text,
  source_offset_minutes integer,
  source_updated_at timestamptz,
  source_hash text,
  mapping_version text not null,
  imported_at timestamptz not null default now(),
  unique (user_id, connection_id, id),
  unique (user_id, connection_id, provider_workout_id),
  check (ended_at is null or ended_at >= started_at),
  foreign key (user_id, connection_id) references public.provider_connections(user_id, id) on delete cascade
);
create table public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  connection_id uuid not null,
  workout_id uuid not null,
  catalog_id uuid not null,
  source_position integer not null check (source_position >= 0),
  name text not null,
  notes text,
  unique (user_id, id),
  unique (workout_id, source_position),
  foreign key (user_id, connection_id, workout_id) references public.workouts(user_id, connection_id, id) on delete cascade,
  foreign key (user_id, connection_id, catalog_id) references public.exercise_catalog(user_id, connection_id, id)
);
create table public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  exercise_id uuid not null,
  source_position integer not null check (source_position >= 0),
  source_type text not null,
  repetitions integer check (repetitions >= 0),
  external_load_kg numeric check (external_load_kg >= 0),
  duration_seconds numeric check (duration_seconds >= 0),
  distance_meters numeric check (distance_meters >= 0),
  recorded_effort numeric,
  load_semantics text not null check (load_semantics in ('external','bodyweight','assisted','unknown')),
  mapping_version text not null,
  unique (exercise_id, source_position),
  foreign key (user_id, exercise_id) references public.workout_exercises(user_id, id) on delete cascade
);

-- Explicit grants and enrollment checks: imports are browser read-only.
do $$ declare t text; begin
  foreach t in array array['provider_connections','exercise_catalog','workouts','workout_exercises','workout_sets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy owner_read on public.%I for select to authenticated using (user_id = auth.uid() and public.is_invited())', t);
  end loop;
end $$;
