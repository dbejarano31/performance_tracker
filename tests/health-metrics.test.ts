import { describe, expect, it } from 'vitest'
import type { HealthSample } from '../packages/contracts/health-browser'
import { healthDailySummary, healthDateBounds } from '../packages/metrics/health'
const sample=(patch:Partial<HealthSample>={}):HealthSample=>({id:'synthetic-1',connection_id:'synthetic-connection',metric:'steps',source_id:'synthetic-source',started_at:'2026-12-10T10:00:00Z',ended_at:'2026-12-10T11:00:00Z',source_bundle_id:'test.writer',source_name:'Synthetic watch',source_version:'1',value:100,unit:'count',category:null,mapping_version:'apple-health.v1',imported_at:'2026-12-10T12:00:00Z',...patch})
const summarize=(samples:HealthSample[],metric:HealthSample['metric']='steps',day='2026-12-10',tz='Europe/Brussels',truncated=false)=>healthDailySummary(samples,metric,'test.writer',day,tz,truncated)
describe('source-specific recorded health summaries',()=>{
 it('resolves actual local DST boundaries',()=>{
  const spring=healthDateBounds('2026-03-29','Europe/Brussels'),fall=healthDateBounds('2026-10-25','Europe/Brussels')
  expect(Date.parse(spring.end)-Date.parse(spring.start)).toBe(23*3600000)
  expect(Date.parse(fall.end)-Date.parse(fall.start)).toBe(25*3600000)
  expect(()=>healthDateBounds('2026-02-30','UTC')).toThrow()
 })
 it('preserves zero, missing data and explicit source choice',()=>{
  expect(summarize([sample({value:0})]).value).toBe(0)
  expect(summarize([]).value).toBeNull()
  expect(healthDailySummary([sample()],'steps','','2026-12-10','UTC').value).toBeNull()
  expect(summarize([sample()], 'steps','2026-12-10','UTC',true).value).toBeNull()
 })
 it('does not combine writers and rejects ambiguous overlaps',()=>{
  expect(summarize([sample(),sample({id:'other',source_bundle_id:'other',value:999})]).value).toBe(100)
  expect(summarize([sample({ended_at:'2026-12-10T10:00:00Z'}),sample({id:'same-instant',ended_at:'2026-12-10T10:00:00Z'})]).value).toBeNull()
  expect(summarize([sample(),sample({id:'overlap',started_at:'2026-12-10T10:30:00Z'})]).value).toBeNull()
  expect(summarize([sample(),sample({id:'adjacent',started_at:'2026-12-10T11:00:00Z',ended_at:'2026-12-10T12:00:00Z'})]).value).toBe(200)
 })
 it('rejects midnight-spanning quantities on both dates instead of inventing allocation',()=>{
  const crossing=sample({started_at:'2026-12-10T22:30:00Z',ended_at:'2026-12-10T23:30:00Z'})
  expect(summarize([crossing]).value).toBeNull()
  expect(summarize([crossing,sample({id:'next',started_at:'2026-12-11T10:00:00Z',ended_at:'2026-12-11T11:00:00Z'})],'steps','2026-12-11').value).toBeNull()
 })
 it('unions asleep stages, excludes in-bed, removes awake overlap and uses wake date',()=>{
  const sleep=sample({metric:'sleep',value:null,unit:null,category:'asleep_core',started_at:'2026-12-09T22:00:00Z',ended_at:'2026-12-10T06:00:00Z'})
  const records=[sleep,{...sleep,id:'duplicate-stage',category:'asleep_unspecified'}, {...sleep,id:'bed',category:'in_bed'}, {...sleep,id:'awake',category:'awake',started_at:'2026-12-10T02:00:00Z',ended_at:'2026-12-10T02:30:00Z'}]
  expect(summarize(records,'sleep').value).toBe(7.5*3600)
  expect(summarize(records,'sleep','2026-12-09').value).toBeNull()
 })
 it('uses UTC elapsed time through DST and latest source-recorded resting heart rate',()=>{
  const sleep=sample({metric:'sleep',value:null,unit:null,category:'asleep_rem',started_at:'2026-10-24T22:00:00Z',ended_at:'2026-10-25T07:00:00Z'})
  expect(summarize([sleep],'sleep','2026-10-25').value).toBe(9*3600)
  expect(summarize([sample({metric:'resting_heart_rate',unit:'bpm',value:50}),sample({id:'later',metric:'resting_heart_rate',unit:'bpm',value:55,started_at:'2026-12-10T12:00:00Z',ended_at:'2026-12-10T12:00:00Z'})],'resting_heart_rate').value).toBe(55)
 })
})
