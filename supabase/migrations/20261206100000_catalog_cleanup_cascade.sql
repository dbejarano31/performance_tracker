-- Catalog rows belong to a connection. Deleting that connection/account must
-- remove exercise instances and sets regardless of the FK trigger order.
-- Importers must update catalog metadata in place, not delete/recreate templates.
alter table public.workout_exercises
  drop constraint workout_exercises_user_id_connection_id_catalog_id_fkey;
alter table public.workout_exercises
  add constraint workout_exercises_user_id_connection_id_catalog_id_fkey
  foreign key (user_id, connection_id, catalog_id)
  references public.exercise_catalog(user_id, connection_id, id)
  on delete cascade;
