begin;
create extension if not exists pgtap;
select plan(25);
-- Reset only reserved synthetic IDs inside this rolled-back test transaction.
delete from auth.users where id in ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222');
delete from public.authorized_emails where email in ('fixture-1@example.test','fixture-2@example.test');
-- Synthetic local fixtures only. No provider payloads or credentials.

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
values ('11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated', 'fixture-1@example.test', now(), '{}', '{}');
insert into public.authorized_emails(email) values ('fixture-1@example.test');
insert into public.profiles(user_id, display_name) values ('11111111-1111-1111-1111-111111111111', 'Synthetic user 1');
insert into public.provider_connections(id,user_id,provider,backfill_start_at)
values ('10000000-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','hevy',now()-interval '90 days');
insert into public.exercise_catalog(id,user_id,connection_id,provider_template_id,label,mapping_version)
values ('10000000-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','10000000-0000-0000-0000-000000000001','synthetic-exercise','Synthetic press','synthetic-v1');
insert into public.workouts(id,user_id,connection_id,provider_workout_id,name,started_at,mapping_version)
values ('10000000-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','10000000-0000-0000-0000-000000000001','synthetic-workout','Synthetic workout',now()-interval '1 day','synthetic-v1');
insert into public.workout_exercises(id,user_id,connection_id,workout_id,catalog_id,source_position,name)
values ('10000000-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003',0,'Synthetic press');
insert into public.workout_sets(user_id,exercise_id,source_position,source_type,repetitions,external_load_kg,load_semantics,mapping_version)
values ('11111111-1111-1111-1111-111111111111','10000000-0000-0000-0000-000000000004',0,'normal',8,20,'external','synthetic-v1'),
       ('11111111-1111-1111-1111-111111111111','10000000-0000-0000-0000-000000000004',1,'unknown',null,null,'unknown','synthetic-v1');

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
values ('22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated', 'fixture-2@example.test', now(), '{}', '{}');
insert into public.authorized_emails(email) values ('fixture-2@example.test');
insert into public.profiles(user_id, display_name) values ('22222222-2222-2222-2222-222222222222', 'Synthetic user 2');
insert into public.provider_connections(id,user_id,provider,backfill_start_at)
values ('20000000-0000-0000-0000-000000000001','22222222-2222-2222-2222-222222222222','hevy',now()-interval '90 days');
insert into public.exercise_catalog(id,user_id,connection_id,provider_template_id,label,mapping_version)
values ('20000000-0000-0000-0000-000000000003','22222222-2222-2222-2222-222222222222','20000000-0000-0000-0000-000000000001','synthetic-exercise','Synthetic press','synthetic-v1');
insert into public.workouts(id,user_id,connection_id,provider_workout_id,name,started_at,mapping_version)
values ('20000000-0000-0000-0000-000000000002','22222222-2222-2222-2222-222222222222','20000000-0000-0000-0000-000000000001','synthetic-workout','Synthetic workout',now()-interval '1 day','synthetic-v1');
insert into public.workout_exercises(id,user_id,connection_id,workout_id,catalog_id,source_position,name)
values ('20000000-0000-0000-0000-000000000004','22222222-2222-2222-2222-222222222222','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000003',0,'Synthetic press');
insert into public.workout_sets(user_id,exercise_id,source_position,source_type,repetitions,external_load_kg,load_semantics,mapping_version)
values ('22222222-2222-2222-2222-222222222222','20000000-0000-0000-0000-000000000004',0,'normal',8,20,'external','synthetic-v1'),
       ('22222222-2222-2222-2222-222222222222','20000000-0000-0000-0000-000000000004',1,'unknown',null,null,'unknown','synthetic-v1');

set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
select is((select count(*) from public.profiles),1::bigint,'owner A sees one profile');
select is((select user_id from public.profiles),'11111111-1111-1111-1111-111111111111'::uuid,'owner A sees own profile');
select is((select count(*) from public.workouts),1::bigint,'owner A sees one workout');
select is((select count(*) from public.workouts where user_id = '22222222-2222-2222-2222-222222222222'),0::bigint,'owner A cannot see B workout');
select is((select count(*) from public.workout_sets),2::bigint,'owner A sees own sets only');
select throws_ok($$delete from public.workouts$$,'42501',null,'browser cannot delete imported workouts');
select throws_ok($$insert into public.workout_sets(user_id) values (auth.uid())$$,'42501',null,'browser cannot insert imported sets');
select throws_ok($$select * from public.authorized_emails$$,'42501',null,'invites are private');
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
select is((select count(*) from public.workouts),1::bigint,'owner B sees one workout');
select is((select user_id from public.workouts),'22222222-2222-2222-2222-222222222222'::uuid,'owner B sees own workout');
reset role;

select throws_ok($$insert into public.workout_sets(user_id,exercise_id,source_position,source_type,load_semantics,mapping_version)
values ('11111111-1111-1111-1111-111111111111','20000000-0000-0000-0000-000000000004',9,'normal','unknown','synthetic-v1')$$,
'23503',null,'privileged writes cannot attach A set to B exercise');
select throws_ok($$insert into public.workout_exercises(user_id,connection_id,workout_id,catalog_id,source_position,name)
values ('11111111-1111-1111-1111-111111111111','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003',9,'Mismatch')$$,
'23503',null,'privileged writes cannot attach A exercise to B workout');
select throws_ok($$insert into public.workouts(user_id,connection_id,provider_workout_id,name,started_at,mapping_version)
values ('11111111-1111-1111-1111-111111111111','20000000-0000-0000-0000-000000000001','mismatch','Mismatch',now(),'synthetic-v1')$$,
'23503',null,'privileged writes cannot attach A workout to B connection');

update public.authorized_emails set active=false where email='fixture-1@example.test';
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',true);
select is((select count(*) from public.profiles),0::bigint,'revoked invite hides profile with old session');
select is((select count(*) from public.workouts),0::bigint,'revoked invite hides workouts with old session');
select throws_ok($$select public.activate_profile()$$,'42501','access not granted','revoked user cannot activate profile');
reset role;
update auth.users set email_confirmed_at=null where id='22222222-2222-2222-2222-222222222222';
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',true);
select throws_ok($$select public.activate_profile()$$,'42501','access not granted','unverified user cannot enroll');
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',true);
select throws_ok($$select public.activate_profile()$$,'42501','access not granted','noninvited identity cannot enroll');
reset role;
set local role anon;
select throws_ok($$select * from public.workouts$$,'42501',null,'anonymous access rejected');
reset role;
-- Privileged cleanup is distinct from browser deletion permissions.
select lives_ok($$delete from public.provider_connections where id='10000000-0000-0000-0000-000000000001'$$,
  'provider cleanup cascades without FK errors');
select is((select count(*) from (
  select user_id from public.exercise_catalog union all
  select user_id from public.workouts union all
  select user_id from public.workout_exercises union all
  select user_id from public.workout_sets
) remaining where user_id='11111111-1111-1111-1111-111111111111'),0::bigint,
  'provider cleanup removes its catalog, workouts, exercises and sets');
select is((select count(*) from public.workouts where user_id='22222222-2222-2222-2222-222222222222'),1::bigint,
  'provider cleanup preserves the other owner');
select lives_ok($$delete from auth.users where id='22222222-2222-2222-2222-222222222222'$$,
  'Auth account cleanup cascades without FK errors');
select is((select count(*) from public.profiles where user_id='22222222-2222-2222-2222-222222222222'),0::bigint,
  'Auth account cleanup removes profile');
select is((select count(*) from public.workout_sets where user_id='22222222-2222-2222-2222-222222222222'),0::bigint,
  'Auth account cleanup removes descendant sets');
select * from finish();
rollback;
