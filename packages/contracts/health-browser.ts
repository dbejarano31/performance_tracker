import type { HealthMetric } from './apple-health'
export type HealthSample = {
  id: string; connection_id: string; metric: HealthMetric; source_id: string;
  started_at: string; ended_at: string; source_bundle_id: string; source_name: string; source_version: string;
  value: number | null; unit: string | null; category: string | null; mapping_version: string; imported_at: string;
}
export type HealthSnapshot = {
  connections: { id: string; connected: boolean; backfill_start_at: string }[];
  streams: { connection_id: string; metric: HealthMetric; last_acknowledged_at: string | null; is_partial: boolean; data_revision?: number }[];
  samples: HealthSample[]; truncated: HealthMetric[];
}
export type HealthDay = Pick<HealthSnapshot, 'samples' | 'truncated'>
export type HealthDayLoader = (day: string, timezone: string, signal: AbortSignal) => Promise<HealthDay>

export type HealthRangeLoader = (start: string, end: string, timezone: string, signal: AbortSignal) => Promise<Record<string, HealthDay>>
