// T2 browser projection; versioned agent schemas will be defined separately at T7.
export type SetRecord = {
  source_position: number; source_type: string; repetitions: number | null;
  external_load_kg: number | null; source_load_kg?: number | null; load_semantics: string;
}
export type Workout = {
  id: string; name: string; started_at: string; ended_at?: string | null; duration_seconds?: number | null; notes: string | null;
  workout_exercises: {
    id: string; catalog_id: string; exercise_catalog?: { provider_type: string | null; load_semantics: string } | null; source_position: number; name: string;
    workout_sets: SetRecord[];
  }[];
}
export type Connection = {
  id: string; provider: string; connection_status: string; backfill_start_at: string;
  backfill_complete: boolean; is_partial: boolean; last_attempt_at: string | null;
  last_successful_sync_at: string | null; last_successful_reconciliation_at: string | null;
  last_error_code: string | null; backfill_next_page?: number; backfill_scan_complete?: boolean;
}
export type BrowserSnapshot = {
  health?: import('./health-browser').HealthSnapshot;
  profile: { user_id: string; display_name: string | null; timezone: string; preferred_unit_system: string };
  workouts: Workout[]; connections: Connection[]; truncated: boolean;
}
