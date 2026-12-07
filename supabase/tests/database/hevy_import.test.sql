begin;
create extension if not exists pgtap;
select plan(14);
insert into auth.users(id,aud,role,email,email_confirmed_at) values('55555555-5555-5555-5555-555555555555','authenticated','authenticated','import-fixture@example.test',now());
insert into public.authorized_emails(email) values('import-fixture@example.test');
insert into public.profiles(user_id) values('55555555-5555-5555-5555-555555555555');
create temporary table connection as select * from public.hevy_begin_oauth('55555555-5555-5555-5555-555555555555',repeat('f',64));
select public.hevy_finish_oauth('55555555-5555-5555-5555-555555555555',(select connection_id from connection),1,'synthetic-subject','synthetic-envelope',now()+interval '1 hour',array['read-workout','read-exercise','read-profile']);
create temporary table lease as select public.hevy_claim_sync('55555555-5555-5555-5555-555555555555') as value;
select is((select value->>'status' from lease),'claimed','an enrolled owner claims a lease');
select is(public.hevy_claim_sync('55555555-5555-5555-5555-555555555555')->>'status','busy','concurrent worker cannot claim the same lease');
select is(public.hevy_mark_refresh('55555555-5555-5555-5555-555555555555',(select connection_id from connection),1,(select (value->>'lease_id')::uuid from lease)),true,'refresh is marked before exchange');
select is(public.hevy_save_refresh('55555555-5555-5555-5555-555555555555',(select connection_id from connection),1,(select (value->>'lease_id')::uuid from lease),'new-synthetic-envelope',now()+interval '1 hour'),true,'rotated envelope saved under lease');
create temporary table payload as select jsonb_build_array(
 jsonb_build_object('source_id','eligible','name','Synthetic workout','started_at',now()-interval '1 day','exercises',jsonb_build_array(
 jsonb_build_object('source_id','synthetic-exercise','name','Synthetic exercise','position',0,'sets',jsonb_build_array(jsonb_build_object('position',0,'type','unknown','reps',null,'load_kg',0))))),
 jsonb_build_object('source_id','older','name','Synthetic older workout','started_at',now()-interval '91 days','exercises','[]'::jsonb)) as value;
select is(public.hevy_commit_page('55555555-5555-5555-5555-555555555555',(select connection_id from connection),1,(select (value->>'lease_id')::uuid from lease),1,false,(select value from payload)),true,'one complete normalized page commits');
select is((select count(*) from public.workouts where user_id='55555555-5555-5555-5555-555555555555'),1::bigint,'older untracked workouts are excluded');
select is((select count(*) from public.workout_sets where user_id='55555555-5555-5555-5555-555555555555' and repetitions is null and source_load_kg=0 and external_load_kg is null),1::bigint,'missing reps and recorded zero stay distinct');
select is((select backfill_next_page from public.provider_connections where id=(select connection_id from connection)),2,'checkpoint advances only after successful page');
select ok((select is_partial and not backfill_complete from public.provider_connections where id=(select connection_id from connection)),'scan never claims verified complete coverage');
create temporary table original as select id from public.workouts where user_id='55555555-5555-5555-5555-555555555555';
truncate lease;insert into lease select public.hevy_claim_sync('55555555-5555-5555-5555-555555555555');
select public.hevy_commit_page('55555555-5555-5555-5555-555555555555',(select connection_id from connection),1,(select (value->>'lease_id')::uuid from lease),2,false,(select value from payload));
select is((select id from public.workouts where user_id='55555555-5555-5555-5555-555555555555'),(select id from original),'retry/source identity preserves app workout id');
select is((select count(*) from public.workout_sets where user_id='55555555-5555-5555-5555-555555555555'),1::bigint,'retry atomically replaces children without duplicates');
truncate lease;insert into lease select public.hevy_claim_sync('55555555-5555-5555-5555-555555555555');
select public.hevy_invalidate_connection('55555555-5555-5555-5555-555555555555',(select connection_id from connection));
select is(public.hevy_commit_page('55555555-5555-5555-5555-555555555555',(select connection_id from connection),1,(select (value->>'lease_id')::uuid from lease),3,true,(select value from payload)),false,'invalidation rejects an in-flight batch');
set local role authenticated;
select throws_ok($$select public.hevy_claim_sync('55555555-5555-5555-5555-555555555555')$$,'42501',null,'browser cannot retrieve a credential lease');
reset role;
select is((select count(*) from public.workouts where user_id='55555555-5555-5555-5555-555555555555'),1::bigint,'failed late batch leaves stored records intact');
select * from finish();
rollback;
