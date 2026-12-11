import type { HealthMetric } from '../contracts/apple-health'
import type { HealthSample } from '../contracts/health-browser'
import { localDay } from './training'
export const HEALTH_METRIC_VERSION = 'health-recorded-v1'
export const healthLabels: Record<HealthMetric, string> = { sleep: 'Sleep', steps: 'Steps', active_energy: 'Active energy', resting_heart_rate: 'Resting heart rate' }
type Interval = [number, number]
function union(intervals: Interval[]): Interval[] {
  const result: Interval[] = []
  for (const [start,end] of intervals.sort((a,b)=>a[0]-b[0])) {
    const last=result.at(-1)
    if(last && start<=last[1])last[1]=Math.max(last[1],end)
    else result.push([start,end])
  }
  return result
}
export function healthDailySummary(samples: HealthSample[], metric: HealthMetric, source: string, day: string, timezone: string, truncated = false) {
  const records = [...new Map(samples.filter(s=>s.metric===metric&&s.source_bundle_id===source).map(s=>[s.id,s])).values()]
  const chosen=records.filter(s=>localDay(metric==='sleep'?s.ended_at:s.started_at,timezone)===day)
  const result = (value: number | null, reason: string | null, evidence=chosen) => ({ metricVersion: HEALTH_METRIC_VERSION, value, reason, recordIds:evidence.map(s=>s.id), source, day, timezone, unit: metric==='sleep'?'seconds':metric==='steps'?'count':metric==='active_energy'?'kcal':'bpm' })
  if(!source)return result(null,'Choose a source')
  if(!chosen.length)return result(null,'No readable records imported for this date')
  if(truncated)return result(null,'Record limit reached; narrow coverage is not yet verified')
  if(metric==='resting_heart_rate') {
    const latest=chosen.sort((a,b)=>b.started_at.localeCompare(a.started_at))[0]
    return result(latest.value,null,[latest])
  }
  if(metric==='sleep') {
    const asleep=chosen.filter(s=>['asleep_unspecified','asleep_core','asleep_deep','asleep_rem'].includes(s.category??''))
    if(!asleep.length)return result(null,'No supported asleep intervals')
    const sleep=union(asleep.map(s=>[Date.parse(s.started_at),Date.parse(s.ended_at)]))
    const awake=union(records.filter(s=>s.category==='awake').map(s=>[Date.parse(s.started_at),Date.parse(s.ended_at)]))
    let milliseconds=0
    for(const [start,end] of sleep) {
      milliseconds+=end-start
      for(const [a,b] of awake)milliseconds-=Math.max(0,Math.min(end,b)-Math.max(start,a))
    }
    return result(milliseconds/1000,null,[...asleep,...records.filter(s=>s.category==='awake'&&sleep.some(([a,b])=>Date.parse(s.started_at)<b&&Date.parse(s.ended_at)>a))])
  }
  // No proportional allocation across local midnights; overlapping source intervals are ambiguous.
  const crossing=records.some(s=>localDay(s.started_at,timezone)!==localDay(new Date(Math.max(Date.parse(s.started_at),Date.parse(s.ended_at)-1)).toISOString(),timezone) && localDay(s.started_at,timezone)<=day && localDay(new Date(Date.parse(s.ended_at)-1).toISOString(),timezone)>=day)
  if(crossing)return result(null,'Intervals cross midnight; a daily total is unavailable')
  const ordered=chosen.sort((a,b)=>a.started_at.localeCompare(b.started_at))
  let previousEnd=-Infinity, previousStart=-Infinity
  for(const sample of ordered) {
    if(Date.parse(sample.started_at)<previousEnd || Date.parse(sample.started_at)===previousStart)return result(null,'Overlapping source intervals; a daily total is unavailable')
    previousEnd=Math.max(previousEnd,Date.parse(sample.ended_at)); previousStart=Date.parse(sample.started_at)
    if(sample.value===null)return result(null,'A recorded value is missing')
  }
  return result(ordered.reduce((total,s)=>total+s.value!,0),null)
}

/** Actual local calendar boundaries, including 23/25-hour DST days. */
export function healthDateBounds(day: string, timezone: string) {
  const midnight=Date.parse(day+'T00:00:00Z')
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(midnight)||new Date(midnight).toISOString().slice(0,10)!==day)throw new Error('invalid_date')
  const boundary=(date:string,center:number)=>{
    let lower=center-36*3600000,upper=center+36*3600000
    while(lower<upper) {
      const middle=Math.floor((lower+upper)/2)
      if(localDay(new Date(middle).toISOString(),timezone)<date)lower=middle+1
      else upper=middle
    }
    return new Date(lower).toISOString()
  }
  const next=new Date(midnight+86400000).toISOString().slice(0,10)
  return {start:boundary(day,midnight),end:boundary(next,midnight+86400000)}
}
