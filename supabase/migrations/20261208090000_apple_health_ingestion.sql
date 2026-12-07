-- Provisional synthetic AH2 slice. Separate from Hevy's OAuth/page-cursor lifecycle.
create table public.apple_health_connections (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(user_id) on delete cascade,
 device_id uuid not null,
 generation integer not null default 1 check(generation > 0),
 connected boolean not null default true,
 backfill_start_at timestamptz not null default (now() - interval '90 days'),
 connected_at timestamptz not null default now(),
 unique(user_id), unique(user_id,id)
);
create table private.apple_health_devices (
 user_id uuid not null, connection_id uuid primary key,
 token_digest text not null check(token_digest ~ '^[0-9a-f]{64}$'),
 foreign key(user_id,connection_id) references public.apple_health_connections(user_id,id) on delete cascade
);
create table public.apple_health_streams (
 user_id uuid not null, connection_id uuid not null,
 metric text not null check(metric in ('sleep','steps','active_energy','resting_heart_rate')),
 sequence integer not null default 0 check(sequence >= 0), checkpoint uuid,
 last_acknowledged_at timestamptz,
 -- A scan/empty read never proves full upstream coverage or granted read permission.
 is_partial boolean not null default true,
 primary key(connection_id,metric), unique(user_id,connection_id,metric),
 foreign key(user_id,connection_id) references public.apple_health_connections(user_id,id) on delete cascade
);
create table public.apple_health_samples (
 id uuid primary key default gen_random_uuid(), user_id uuid not null,
 connection_id uuid not null, metric text not null, source_id uuid not null,
 started_at timestamptz not null, ended_at timestamptz not null,
 source_bundle_id text not null check(length(source_bundle_id) between 1 and 255),
 source_name text not null check(length(source_name) between 1 and 255),
 source_version text not null check(length(source_version) between 1 and 100),
 value double precision, unit text, category text,
 mapping_version text not null default 'apple-health.v1', imported_at timestamptz not null default now(),
 unique(user_id,connection_id,metric,source_id),
 foreign key(user_id,connection_id,metric) references public.apple_health_streams(user_id,connection_id,metric) on delete cascade,
 check(ended_at >= started_at),
 check((metric='sleep' and ended_at>started_at and value is null and unit is null and category is not null and category in ('in_bed','awake','asleep_unspecified','asleep_core','asleep_deep','asleep_rem'))
    or (metric<>'sleep' and unit is not null and category is null and value is not null and value>=0 and value<'Infinity'::float8
      and ((metric='steps' and unit='count' and value=floor(value)) or (metric='active_energy' and unit='kcal') or (metric='resting_heart_rate' and unit='bpm' and value>0))))
);
create table private.apple_health_receipts (
 user_id uuid not null, connection_id uuid not null, generation integer not null,
 batch_id uuid not null, metric text not null, sequence integer not null,
 checkpoint uuid not null, payload_digest text not null,
 primary key(connection_id,generation,batch_id), unique(connection_id,generation,metric,sequence),
 foreign key(user_id,connection_id,metric) references public.apple_health_streams(user_id,connection_id,metric) on delete cascade
);

alter table public.apple_health_connections enable row level security;
alter table public.apple_health_streams enable row level security;
alter table public.apple_health_samples enable row level security;
revoke all on public.apple_health_connections,public.apple_health_streams,public.apple_health_samples from anon,authenticated;
grant select on public.apple_health_connections,public.apple_health_streams,public.apple_health_samples to authenticated;
create policy apple_health_connection_read on public.apple_health_connections for select to authenticated using(user_id=auth.uid() and public.is_invited() and connected);
create policy apple_health_stream_read on public.apple_health_streams for select to authenticated using(user_id=auth.uid() and public.is_invited() and exists(select 1 from public.apple_health_connections c where c.id=connection_id and c.user_id=auth.uid() and c.connected));
create policy apple_health_sample_read on public.apple_health_samples for select to authenticated using(user_id=auth.uid() and public.is_invited() and exists(select 1 from public.apple_health_connections c where c.id=connection_id and c.user_id=auth.uid() and c.connected));
revoke all on private.apple_health_devices,private.apple_health_receipts from public,anon,authenticated;

create function public.apple_health_pair(p_user uuid,p_device uuid,p_digest text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.apple_health_connections;
begin
 -- Serialize replacement/revocation even when the owner has no connection yet.
 perform 1 from public.profiles where user_id=p_user for update;
 if not private.is_enrolled(p_user) then raise exception 'access not granted' using errcode='42501'; end if;
 if p_device is null or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then raise exception 'invalid pairing' using errcode='22023'; end if;
 insert into public.apple_health_connections(user_id,device_id) values(p_user,p_device)
 on conflict(user_id) do update set device_id=excluded.device_id,generation=public.apple_health_connections.generation+1,connected=true,
 backfill_start_at=case when public.apple_health_connections.connected then public.apple_health_connections.backfill_start_at else now()-interval '90 days' end,
 connected_at=now() returning * into c;
 insert into private.apple_health_devices values(p_user,c.id,p_digest)
 on conflict(connection_id) do update set token_digest=excluded.token_digest;
 delete from private.apple_health_receipts where connection_id=c.id;
 update public.apple_health_streams set sequence=0,checkpoint=null,last_acknowledged_at=null,is_partial=true where connection_id=c.id;
 insert into public.apple_health_streams(user_id,connection_id,metric)
 select p_user,c.id,m from unnest(array['sleep','steps','active_energy','resting_heart_rate']) m on conflict do nothing;
 return jsonb_build_object('connection_id',c.id,'device_id',c.device_id,'generation',c.generation,'backfill_start_at',c.backfill_start_at);
end; $$;

create function public.apple_health_commit(p_user uuid,p_digest text,p_batch jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.apple_health_connections; s public.apple_health_streams; receipt private.apple_health_receipts;
 ch jsonb; metric_name text:=p_batch->>'metric'; payload_hash text; kept integer:=0;
begin
 perform 1 from public.profiles where user_id=p_user for update;
 if not private.is_enrolled(p_user) then raise exception 'access not granted' using errcode='42501'; end if;
 select * into c from public.apple_health_connections where user_id=p_user for update;
 if not found or not c.connected or c.device_id is distinct from (p_batch->>'device_id')::uuid or c.generation is distinct from (p_batch->>'generation')::integer
   or not exists(select 1 from private.apple_health_devices where connection_id=c.id and user_id=p_user and token_digest=p_digest)
 then raise exception 'device not authorized' using errcode='42501'; end if;
 if p_batch->>'schema_version' is distinct from 'apple-health.v1' or jsonb_typeof(p_batch->'changes') is distinct from 'array' or jsonb_array_length(p_batch->'changes')>100 or octet_length(p_batch::text)>262144 then
 raise exception 'invalid batch' using errcode='22023'; end if;
 -- Canonical jsonb digest makes field order irrelevant and binds a replay to its exact contents.
 payload_hash:=encode(extensions.digest(p_batch::text,'sha256'),'hex');
 select * into receipt from private.apple_health_receipts where connection_id=c.id and generation=c.generation and batch_id=(p_batch->>'batch_id')::uuid;
 if found then
   if receipt.payload_digest<>payload_hash then raise exception 'batch conflict' using errcode='40001'; end if;
   return jsonb_build_object('batch_id',receipt.batch_id,'checkpoint',receipt.checkpoint,'sequence',receipt.sequence,'replayed',true);
 end if;
 select * into s from public.apple_health_streams where connection_id=c.id and metric=metric_name for update;
 if not found or (p_batch->>'sequence')::integer<>s.sequence+1 or (p_batch->>'previous_checkpoint')::uuid is distinct from s.checkpoint or (p_batch->>'checkpoint')::uuid is null
 then raise exception 'checkpoint conflict' using errcode='40001'; end if;
 for ch in select value from jsonb_array_elements(p_batch->'changes') loop
  if ch->>'operation'='delete' then
   delete from public.apple_health_samples where user_id=p_user and connection_id=c.id and metric=metric_name and source_id=(ch->>'source_id')::uuid;
  elsif ch->>'operation'='upsert' then
   if (ch->>'ended_at')::timestamptz>=c.backfill_start_at or exists(select 1 from public.apple_health_samples where user_id=p_user and connection_id=c.id and metric=metric_name and source_id=(ch->>'source_id')::uuid) then
    insert into public.apple_health_samples(user_id,connection_id,metric,source_id,started_at,ended_at,source_bundle_id,source_name,source_version,value,unit,category)
    values(p_user,c.id,metric_name,(ch->>'source_id')::uuid,(ch->>'started_at')::timestamptz,(ch->>'ended_at')::timestamptz,ch->'source'->>'bundle_id',ch->'source'->>'name',ch->'source'->>'version',(ch->>'value')::float8,ch->>'unit',ch->>'category')
    on conflict(user_id,connection_id,metric,source_id) do update set started_at=excluded.started_at,ended_at=excluded.ended_at,source_bundle_id=excluded.source_bundle_id,source_name=excluded.source_name,source_version=excluded.source_version,value=excluded.value,unit=excluded.unit,category=excluded.category,imported_at=now();
    kept:=kept+1;
   end if;
  else raise exception 'invalid change' using errcode='22023'; end if;
 end loop;
 insert into private.apple_health_receipts values(p_user,c.id,c.generation,(p_batch->>'batch_id')::uuid,metric_name,(p_batch->>'sequence')::integer,(p_batch->>'checkpoint')::uuid,payload_hash);
 update public.apple_health_streams set sequence=(p_batch->>'sequence')::integer,checkpoint=(p_batch->>'checkpoint')::uuid,last_acknowledged_at=now() where connection_id=c.id and metric=metric_name;
 return jsonb_build_object('batch_id',p_batch->>'batch_id','checkpoint',p_batch->>'checkpoint','sequence',(p_batch->>'sequence')::integer,'replayed',false);
end; $$;

create function public.apple_health_disconnect(p_user uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.profiles where user_id=p_user for update;
 if not private.is_enrolled(p_user) then raise exception 'access not granted' using errcode='42501'; end if;
 update public.apple_health_connections set connected=false,generation=generation+1 where user_id=p_user;
 delete from private.apple_health_devices where user_id=p_user;
 delete from public.apple_health_streams where user_id=p_user;
 return true;
end; $$;
revoke all on function public.apple_health_pair(uuid,uuid,text),public.apple_health_commit(uuid,text,jsonb),public.apple_health_disconnect(uuid) from public,anon,authenticated;
grant execute on function public.apple_health_pair(uuid,uuid,text),public.apple_health_commit(uuid,text,jsonb),public.apple_health_disconnect(uuid) to service_role;
