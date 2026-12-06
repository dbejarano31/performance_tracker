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
