begin;
create extension if not exists pgtap;
select plan(37);
insert into auth.users(id,aud,role,email,email_confirmed_at) values
 ('a1111111-1111-4111-8111-111111111111','authenticated','authenticated','health-one@example.test',now()),
 ('a2222222-2222-4222-8222-222222222222','authenticated','authenticated','health-two@example.test',now());
insert into public.authorized_emails(email) values('health-one@example.test'),('health-two@example.test');
insert into public.profiles(user_id) values('a1111111-1111-4111-8111-111111111111'),('a2222222-2222-4222-8222-222222222222');
create temporary table health_pair as select public.apple_health_pair('a1111111-1111-4111-8111-111111111111','d1111111-1111-4111-8111-111111111111',repeat('a',64)) value;
select is((select value->>'generation' from health_pair),'1','first generation paired');
create temporary table health_batch as select jsonb_build_object('schema_version','apple-health.v1','device_id','d1111111-1111-4111-8111-111111111111','generation',1,'batch_id','b1111111-1111-4111-8111-111111111111','metric','steps','sequence',1,'previous_checkpoint',null,'checkpoint','c1111111-1111-4111-8111-111111111111','changes',jsonb_build_array(jsonb_build_object('operation','upsert','source_id','e1111111-1111-4111-8111-111111111111','started_at',now()-interval '1 day','ended_at',now()-interval '1 day'+interval '1 minute','source',jsonb_build_object('bundle_id','example.synthetic','name','Synthetic writer','version','1'),'value',0,'unit','count','category',null))) value;
select is(public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('a',64),(select value from health_batch))->>'sequence','1','atomic sample and checkpoint commit');
select is((select value from public.apple_health_samples where user_id='a1111111-1111-4111-8111-111111111111'),0::float8,'recorded zero preserved');
select is(public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('a',64),(select value from health_batch))->>'replayed','true','lost acknowledgment safely replays');
select is((select count(*) from public.apple_health_samples where user_id='a1111111-1111-4111-8111-111111111111'),1::bigint,'no duplicate sample');
select is((select data_revision from public.apple_health_streams where user_id='a1111111-1111-4111-8111-111111111111' and metric='steps'),1::bigint,'addition increments data revision and exact replay does not');
select throws_ok($$select public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('a',64),(select jsonb_set(value,'{changes,0,value}','9') from health_batch))$$,'40001',null,'same batch ID different content rejected');
select throws_ok($$select public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('b',64),(select value from health_batch))$$,'42501',null,'wrong device secret rejected');
select throws_ok($$select public.apple_health_commit('a2222222-2222-4222-8222-222222222222',repeat('a',64),(select value from health_batch))$$,'42501',null,'other owner cannot use device proof');
select throws_ok($$select public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('a',64),(select value || jsonb_build_object('batch_id','b2222222-2222-4222-8222-222222222222','sequence',3) from health_batch))$$,'40001',null,'out-of-order batch rejected');
select ok((select is_partial from public.apple_health_streams where user_id='a1111111-1111-4111-8111-111111111111' and metric='steps'),'ack does not claim complete upstream coverage');
select throws_ok($$insert into public.apple_health_samples(user_id,connection_id,metric,source_id,started_at,ended_at,source_bundle_id,source_name,source_version,value,unit) select 'a2222222-2222-4222-8222-222222222222', (value->>'connection_id')::uuid,'steps','e2222222-2222-4222-8222-222222222222',now(),now(),'test','test','1',1,'count' from health_pair$$,'23503',null,'composite stream parent rejects other owner');
set local role authenticated;
select set_config('request.jwt.claim.sub','a2222222-2222-4222-8222-222222222222',true);
select is((select count(*) from public.apple_health_samples),0::bigint,'other browser identity cannot read samples');
select set_config('request.jwt.claim.sub','a1111111-1111-4111-8111-111111111111',true);
select is((select count(*) from public.apple_health_samples),1::bigint,'owner can read imported samples');
select throws_ok($$delete from public.apple_health_samples$$,'42501',null,'browser cannot mutate imported records');
select throws_ok($$select public.apple_health_pair('a1111111-1111-4111-8111-111111111111','d1111111-1111-4111-8111-111111111111',repeat('a',64))$$,'42501',null,'browser cannot bypass native endpoint');
reset role;
-- All-or-nothing failures cannot leave the first sample or advance the stream.
create temporary table invalid_health_batch as select value || jsonb_build_object('batch_id','b4444444-4444-4444-8444-444444444444','sequence',2,'previous_checkpoint',value->'checkpoint','checkpoint','c4444444-4444-4444-8444-444444444444','changes',jsonb_build_array(
 jsonb_set(value->'changes'->0,'{value}','10'),
 (value->'changes'->0)||jsonb_build_object('source_id','e4444444-4444-4444-8444-444444444444','unit','kg')))
 value from health_batch;
select throws_ok($$select public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('a',64),(select value from invalid_health_batch))$$,'23514',null,'invalid later sample rolls back the full batch');
select is((select sequence from public.apple_health_streams where user_id='a1111111-1111-4111-8111-111111111111' and metric='steps'),1,'failed batch never advances checkpoint');
select is((select value from public.apple_health_samples where user_id='a1111111-1111-4111-8111-111111111111'),0::float8,'earlier write in failed batch also rolls back');
select throws_ok($$select public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('a',64),(select value - 'generation' from health_batch))$$,'42501',null,'missing generation cannot bypass privileged authorization');
-- A second stream checks retained history on phone replacement.
create temporary table energy_batch as select value||jsonb_build_object('metric','active_energy','batch_id','b5555555-5555-4555-8555-555555555555','checkpoint','c5555555-5555-4555-8555-555555555555','changes',jsonb_build_array((value->'changes'->0)||jsonb_build_object('value',123,'unit','kcal'))) value from health_batch;
select is(public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('a',64),(select value from energy_batch))->>'sequence','1','energy has independent ordered checkpoint');
-- Update the same observed record to a timestamp before cutoff, as explicit correction evidence.
select public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('a',64),(select value||jsonb_build_object('batch_id','b6666666-6666-4666-8666-666666666666','sequence',2,'previous_checkpoint',value->'checkpoint','checkpoint','c6666666-6666-4666-8666-666666666666','changes',jsonb_build_array((value->'changes'->0)||jsonb_build_object('started_at',now()-interval '100 days','ended_at',now()-interval '100 days'+interval '1 minute','value',124))) from energy_batch));
select is((select value from public.apple_health_samples where user_id='a1111111-1111-4111-8111-111111111111' and metric='active_energy'),124::float8,'known corrections outside cutoff remain addressable');

-- Sequential deletion follows the acknowledged addition, including after a lost ACK.
select public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('a',64),(select value || jsonb_build_object('batch_id','b2222222-2222-4222-8222-222222222222','sequence',2,'previous_checkpoint',value->'checkpoint','checkpoint','c2222222-2222-4222-8222-222222222222','changes',jsonb_build_array(jsonb_build_object('operation','delete','source_id','e1111111-1111-4111-8111-111111111111'))) from health_batch));
select is((select count(*) from public.apple_health_samples where user_id='a1111111-1111-4111-8111-111111111111' and metric='steps'),0::bigint,'explicit deletion removes known record');
select is((select data_revision from public.apple_health_streams where user_id='a1111111-1111-4111-8111-111111111111' and metric='steps'),2::bigint,'deletion invalidates retained day reads');
select public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('a',64),(select value from health_batch));
select is((select count(*) from public.apple_health_samples where user_id='a1111111-1111-4111-8111-111111111111' and metric='steps'),0::bigint,'late replay of addition does not resurrect deletion');
-- A fresh empty checkpoint does not delete anything, older untracked samples are excluded.
select public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('a',64),(select value || jsonb_build_object('batch_id','b3333333-3333-4333-8333-333333333333','sequence',3,'previous_checkpoint','c2222222-2222-4222-8222-222222222222','checkpoint','c3333333-3333-4333-8333-333333333333','changes',jsonb_build_array(jsonb_set(jsonb_set((value->'changes'->0),'{started_at}',to_jsonb(now()-interval '91 days')),'{ended_at}',to_jsonb(now()-interval '91 days'+interval '1 minute')))) from health_batch));
select is((select count(*) from public.apple_health_samples where user_id='a1111111-1111-4111-8111-111111111111' and metric='steps'),0::bigint,'fixed backfill excludes older untracked samples');
select is((select data_revision from public.apple_health_streams where user_id='a1111111-1111-4111-8111-111111111111' and metric='steps'),3::bigint,'nonempty batch conservatively invalidates data');
select public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('a',64),(select value || jsonb_build_object('batch_id','b7777777-7777-4777-8777-777777777777','sequence',4,'previous_checkpoint','c3333333-3333-4333-8333-333333333333','checkpoint','c7777777-7777-4777-8777-777777777777','changes','[]'::jsonb) from health_batch));
select is((select data_revision from public.apple_health_streams where user_id='a1111111-1111-4111-8111-111111111111' and metric='steps'),3::bigint,'empty acknowledgment preserves data revision');
select public.apple_health_pair('a1111111-1111-4111-8111-111111111111','d2222222-2222-4222-8222-222222222222',repeat('b',64));
select throws_ok($$select public.apple_health_commit('a1111111-1111-4111-8111-111111111111',repeat('a',64),(select value from health_batch))$$,'42501',null,'replacement invalidates old generation including exact replays');
select is((select value from public.apple_health_samples where user_id='a1111111-1111-4111-8111-111111111111' and metric='active_energy'),124::float8,'replacement preserves retained records beyond initial window');
select is((select backfill_start_at from public.apple_health_connections where user_id='a1111111-1111-4111-8111-111111111111'),(select (value->>'backfill_start_at')::timestamptz from health_pair),'replacement preserves fixed initial cutoff');

update public.authorized_emails set active=false where email='health-one@example.test';
select throws_ok($$select public.apple_health_pair('a1111111-1111-4111-8111-111111111111','d1111111-1111-4111-8111-111111111111',repeat('a',64))$$,'42501',null,'revoked enrollment cannot pair');
set local role authenticated;
select is((select count(*) from public.apple_health_samples),0::bigint,'inactive owner cannot read retained samples with old identity');
reset role;
update public.authorized_emails set active=true where email='health-one@example.test';
select ok(public.apple_health_disconnect('a1111111-1111-4111-8111-111111111111'),'disconnect revokes then purges streams');
select is((select count(*) from private.apple_health_devices where user_id='a1111111-1111-4111-8111-111111111111'),0::bigint,'device proof deleted');
select is((select count(*) from private.apple_health_receipts where user_id='a1111111-1111-4111-8111-111111111111'),0::bigint,'receipts deleted with streams');
select is((select count(*) from public.apple_health_samples where user_id='a1111111-1111-4111-8111-111111111111'),0::bigint,'disconnect removes all retained normalized records');
select * from finish();
rollback;
