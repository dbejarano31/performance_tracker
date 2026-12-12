import { describe, expect, it } from 'vitest'
import { ouraIntegration } from '../packages/contracts/oura'
import { initialOuraWindow, parseOuraPage, planOuraPage } from '../supabase/functions/_shared/oura'

// Invented provider-shaped examples, never captured account records.
const activity = { id: 'synthetic-activity', day: '2026-12-10', steps: 4123, active_calories: 230, total_calories: 1870, score: 88, notes: 'must not be retained' }
const sleep = { id: 'synthetic-sleep', day: '2026-12-10', bedtime_start: '2026-12-09T23:00:00+01:00', bedtime_end: '2026-12-10T07:00:00+01:00', type: 'long_sleep', total_sleep_duration: 27000, lowest_heart_rate: 52 }
describe('offline Oura scaffold', () => {
  it('keeps live integration disabled and requests only the intended scope/datasets', () => {
    expect(ouraIntegration.liveEnabled).toBe(false)
    expect(ouraIntegration.scopes).toEqual(['daily'])
    expect(ouraIntegration.datasets).toEqual(['daily_activity', 'sleep'])
  })
  it('keeps activity energy fields distinct and drops unselected data', () => {
    const result = parseOuraPage('daily_activity', { data: [activity], next_token: null })
    expect(result.records).toEqual([{ id: activity.id, day: activity.day, steps: 4123, active_calories: 230, total_calories: 1870 }])
    expect(result).toMatchObject({ provider: 'oura', dataset: 'daily_activity', coverage: 'unverified', scanComplete: true })
    expect(JSON.stringify(result)).not.toContain('notes')
    expect(JSON.stringify(result)).not.toContain('score')
  })
  it('keeps missing values null and preserves genuine zero measurements', () => {
    expect(parseOuraPage('daily_activity', { data: [{ id: 'empty', day: activity.day, steps: 0, active_calories: null }] }).records[0]).toEqual({ id: 'empty', day: activity.day, steps: 0, active_calories: null, total_calories: null })
  })
  it('preserves sleep periods, provider dates and names without relabeling lowest HR as resting HR', () => {
    const result = parseOuraPage('sleep', { data: [sleep, { ...sleep, id: 'nap', type: 'late_nap' }], next_token: 'opaque+/token' })
    expect(result.records[0]).toEqual(sleep)
    expect(result.scanComplete).toBe(false)
    expect(result.nextToken).toBe('opaque+/token')
    expect(JSON.stringify(result)).not.toContain('resting_heart_rate')
  })
  it('rejects malformed, oversized and duplicated pages with payload-free errors', () => {
    for (const data of [[{ ...activity, steps: -1 }], [{ ...activity, steps: 1.5 }], [{ ...activity, day: '2026-02-30' }], [{ ...activity, active_calories: Infinity }], [activity, activity], Array(1001).fill(activity)]) {
      expect(() => parseOuraPage('daily_activity', { data })).toThrow('unsupported_oura_schema')
    }
    expect(() => parseOuraPage('sleep', { data: [{ ...sleep, bedtime_end: '2026-01-01T00:00:00Z' }] })).toThrow('unsupported_oura_schema')
    expect(() => parseOuraPage('sleep', { data: [{ ...sleep, bedtime_start: '2026-12-09T23:00:00' }] })).toThrow('unsupported_oura_schema')
  })
  it('plans only allowlisted read requests and encodes opaque pagination tokens', () => {
    const result = planOuraPage('daily_activity', { sourceStartDate: '2026-09-11', throughDate: '2026-12-10' }, 'opaque+/token')
    const url = new URL(result.url)
    expect(url.origin).toBe('https://api.ouraring.com')
    expect(url.pathname).toBe('/v2/usercollection/daily_activity')
    expect(url.searchParams.get('next_token')).toBe('opaque+/token')
    expect(result).toMatchObject({ method: 'GET', requiredScopes: ['daily'], redirect: 'error' })
    expect(() => planOuraPage('https://evil.example' as 'sleep', { sourceStartDate: '2026-09-11', throughDate: '2026-12-10' })).toThrow('unsupported_oura_schema')
    expect(() => planOuraPage('sleep', { sourceStartDate: '2026-12-11', throughDate: '2026-12-10' })).toThrow('unsupported_oura_schema')
    expect(() => planOuraPage('sleep', { sourceStartDate: '2020-01-01', throughDate: '2026-12-10' })).toThrow('unsupported_oura_schema')
  })
  it('sets the fixed 90-day instant cutoff without replacing it on pagination', () => {
    const window = initialOuraWindow('2026-12-10T10:00:00Z', 'Europe/Brussels')
    expect(window).toEqual({ connectedAt: '2026-12-10T10:00:00Z', startAt: '2026-09-11T10:00:00.000Z', sourceStartDate: '2026-09-11' })
    const dates = { sourceStartDate: window.sourceStartDate, throughDate: '2026-12-10' }
    const first = planOuraPage('sleep', dates), next = planOuraPage('sleep', dates, 'page-two')
    expect(new URL(first.url).searchParams.get('start_date')).toBe(new URL(next.url).searchParams.get('start_date'))
    expect(() => initialOuraWindow('invalid', 'UTC')).toThrow('unsupported_oura_schema')
  })
})
