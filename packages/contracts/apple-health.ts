/** Device uploads only. This contract does not grant browser or agent mutation access. */
export const healthMetrics = ['sleep', 'steps', 'active_energy', 'resting_heart_rate'] as const
export type HealthMetric = typeof healthMetrics[number]
export const sleepCategories = ['in_bed', 'awake', 'asleep_unspecified', 'asleep_core', 'asleep_deep', 'asleep_rem'] as const
export const healthUnits = { sleep: null, steps: 'count', active_energy: 'kcal', resting_heart_rate: 'bpm' } as const
export const HEALTH_BATCH_LIMIT = 100
export const HEALTH_BODY_LIMIT = 262144
export type HealthSource = { bundle_id: string; name: string; version: string }
export type HealthChange = { operation: 'delete'; source_id: string } | {
  operation: 'upsert'; source_id: string; started_at: string; ended_at: string
  source: HealthSource; value: number | null; unit: string | null; category: string | null
}
export type HealthBatch = {
  schema_version: 'apple-health.v1'; device_id: string; generation: number
  batch_id: string; metric: HealthMetric; sequence: number
  previous_checkpoint: string | null; checkpoint: string; changes: HealthChange[]
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isHealthUUID = (value: unknown): value is string => typeof value === 'string' && uuid.test(value)
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const keys = (v: Record<string, unknown>, names: string[]) => Object.keys(v).length === names.length && names.every(k => Object.hasOwn(v, k))
const integer = (v: unknown) => Number.isSafeInteger(v) && Number(v) > 0 && Number(v) <= 2147483647
const text = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f]/.test(v)
const instant = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,19) === v.slice(0,19)
/** Strict closed shape. Returns no offending value so error logs cannot leak measurements. */
export function parseHealthBatch(value: unknown): HealthBatch {
  const invalid = () => { throw new Error('invalid_health_batch') }
  if (!object(value) || !keys(value, ['schema_version','device_id','generation','batch_id','metric','sequence','previous_checkpoint','checkpoint','changes'])) return invalid()
  if (value.schema_version !== 'apple-health.v1' || !isHealthUUID(value.device_id) || !isHealthUUID(value.batch_id) || !isHealthUUID(value.checkpoint) || !(value.previous_checkpoint === null || isHealthUUID(value.previous_checkpoint)) || !integer(value.generation) || !integer(value.sequence) || !healthMetrics.includes(value.metric as HealthMetric) || !Array.isArray(value.changes) || value.changes.length > HEALTH_BATCH_LIMIT) return invalid()
  const metric = value.metric as HealthMetric
  const ids = new Set<string>()
  for (const change of value.changes) {
    if (!object(change) || !isHealthUUID(change.source_id) || ids.has(change.source_id.toLowerCase())) return invalid()
    ids.add(change.source_id.toLowerCase())
    if (change.operation === 'delete') {
      if (!keys(change, ['operation','source_id'])) return invalid()
      continue
    }
    if (change.operation !== 'upsert' || !keys(change, ['operation','source_id','started_at','ended_at','source','value','unit','category']) || !instant(change.started_at) || !instant(change.ended_at) || Date.parse(change.ended_at) < Date.parse(change.started_at) || !object(change.source) || !keys(change.source, ['bundle_id','name','version']) || !text(change.source.bundle_id,255) || !text(change.source.name,255) || !text(change.source.version,100)) return invalid()
    if (metric === 'sleep') {
      if (change.value !== null || change.unit !== null || !sleepCategories.includes(change.category as typeof sleepCategories[number]) || change.started_at === change.ended_at) return invalid()
    } else if (change.category !== null || change.unit !== healthUnits[metric] || typeof change.value !== 'number' || !Number.isFinite(change.value) || change.value < 0 || (metric === 'steps' && !Number.isSafeInteger(change.value)) || (metric === 'resting_heart_rate' && change.value <= 0)) return invalid()
  }
  return value as HealthBatch
}
