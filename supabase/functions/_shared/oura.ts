import type { OuraDataset, OuraPage, OuraRecords } from '../../../packages/contracts/oura.ts'
import { localDay } from '../../../packages/metrics/training.ts'

const fail = (): never => { throw new Error('unsupported_oura_schema') }
const object = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : fail()
const text = (value: unknown, limit = 255): string => typeof value === 'string' && value.length > 0 && value.length <= limit && !/[\u0000-\u0020\u007f]/.test(value) ? value : fail()
const date = (value: unknown): string => {
  const day = text(value, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day) return fail()
  return day
}
const instant = (value: unknown): string => {
  const time = text(value, 40)
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(time) || !Number.isFinite(Date.parse(time))) return fail()
  return time
}
const number = (value: unknown, integer = false): number | null => {
  if (value === undefined || value === null) return null
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && (!integer || Number.isSafeInteger(value)) ? value : fail()
}
/** Whitelisted projection only; drops notes, scores and unselected fields instead of archiving payloads. */
export function parseOuraPage<D extends OuraDataset>(dataset: D, input: unknown): OuraPage<D> {
  if (!['daily_activity', 'sleep'].includes(dataset)) return fail()
  const page = object(input)
  if (!Array.isArray(page.data) || page.data.length > 1000) return fail()
  const nextToken = page.next_token == null ? null : text(page.next_token, 4096)
  const ids = new Set<string>()
  const records = page.data.map(value => {
    const row = object(value), id = text(row.id), day = date(row.day)
    if (ids.has(id)) return fail()
    ids.add(id)
    if (dataset === 'daily_activity') return { id, day, steps: number(row.steps, true), active_calories: number(row.active_calories), total_calories: number(row.total_calories) }
    const start = instant(row.bedtime_start), end = instant(row.bedtime_end)
    if (Date.parse(end) < Date.parse(start)) return fail()
    return { id, day, bedtime_start: start, bedtime_end: end, type: text(row.type, 100), total_sleep_duration: number(row.total_sleep_duration, true), lowest_heart_rate: number(row.lowest_heart_rate) }
  }) as OuraRecords[D][]
  return { provider: 'oura', dataset, mappingVersion: 'oura-v2-provisional-v1', records, nextToken, scanComplete: nextToken === null, coverage: 'unverified' }
}

/** Fixed initial cutoff. Persist this with a future connection; never recompute it on resume. */
export function initialOuraWindow(connectedAt: string, timezone: string) {
  const connected = instant(connectedAt)
  const startAt = new Date(Date.parse(connected) - 90 * 86400000).toISOString()
  return { startAt, connectedAt: connected, sourceStartDate: localDay(startAt, timezone) }
}
/** Pure one-page request plan, not an HTTP client. No token, network, mutation or arbitrary URL interface. */
export function planOuraPage(dataset: OuraDataset, window: { sourceStartDate: string; throughDate: string }, nextToken: string | null = null) {
  if (!['daily_activity', 'sleep'].includes(dataset)) return fail()
  const start = date(window.sourceStartDate), end = date(window.throughDate)
  if (start > end || Date.parse(end) - Date.parse(start) > 366 * 86400000) return fail()
  const url = new URL(`https://api.ouraring.com/v2/usercollection/${dataset}`)
  url.searchParams.set('start_date', start); url.searchParams.set('end_date', end)
  if (nextToken !== null) url.searchParams.set('next_token', text(nextToken, 4096))
  return { method: 'GET' as const, url: url.toString(), requiredScopes: ['daily'] as const, redirect: 'error' as const }
}
