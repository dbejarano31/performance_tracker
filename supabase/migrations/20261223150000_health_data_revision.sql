-- Cache invalidation distinguishes acknowledged empty checks from batches containing data changes.
alter table public.apple_health_streams add column data_revision bigint not null default 0;

create or replace function public.apple_health_commit(p_user uuid,p_digest text,p_batch jsonb) returns jsonb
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
 update public.apple_health_streams set sequence=(p_batch->>'sequence')::integer,checkpoint=(p_batch->>'checkpoint')::uuid,last_acknowledged_at=now(),data_revision=data_revision+case when jsonb_array_length(p_batch->'changes')>0 then 1 else 0 end where connection_id=c.id and metric=metric_name;
 return jsonb_build_object('batch_id',p_batch->>'batch_id','checkpoint',p_batch->>'checkpoint','sequence',(p_batch->>'sequence')::integer,'replayed',false);
end; $$;

