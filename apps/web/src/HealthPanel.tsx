import { Children, Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { HealthDay, HealthDayLoader, HealthRangeLoader, HealthSnapshot } from '../../../packages/contracts/health-browser'
import { healthMetrics, type HealthMetric } from '../../../packages/contracts/apple-health'
import { healthDailySummary, healthLabels } from '../../../packages/metrics/health'
import { dateBuckets, localDay, shiftDay } from '../../../packages/metrics/training'
import { formatDuration } from './TrainingMetrics'
import { MetricTrend } from './MetricTrend'

export type HealthSources = Partial<Record<HealthMetric, string>>
export type HealthRangeCache = {key:string;data:Map<string,HealthDay>}
export type HealthDiagnostics = { metric:HealthMetric; source:string; day:string; received:string|null; reason:string|null; daysAvailable:number; daysRequested:number }[]
const usesAutomaticWriter = (metric: HealthMetric) => metric === 'steps' || metric === 'active_energy'
export function HealthSourceSettings({ health, sources, onChange, timezone, diagnostics = [] }: { health?: HealthSnapshot; sources: HealthSources; onChange: (sources: HealthSources) => void; timezone: string; diagnostics?: HealthDiagnostics }) {
  return <section className="panel"><div className="panel-heading"><div><h2>Health data sources</h2><p>Choose one writer per metric. Choices apply across Health and the cockpit.</p></div></div>
    <div className="source-settings">{healthMetrics.map(metric => {
      const available = sourceOptions(health?.samples ?? [], metric)
      const stream=health?.streams.find(s=>s.metric===metric)
      const displayed=diagnostics.find(item=>item.metric===metric)
      const time=(value:string|null|undefined)=>value?new Intl.DateTimeFormat('en-GB',{timeZone:timezone,day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(value)):'Not available'
      return <div className="health-source" key={metric}><label>{healthLabels[metric]}<select aria-label={`${healthLabels[metric]} source`} value={sources[metric] ?? ''} onChange={e => onChange({ ...sources, [metric]: e.target.value })}><option value="">{usesAutomaticWriter(metric) ? 'Automatic · latest usable writer' : available.length === 1 ? `Automatic · ${available[0][1]}` : 'Choose a source'}</option>{sources[metric] && !available.some(([id]) => id === sources[metric]) && <option value={sources[metric]}>Selected writer (currently unavailable)</option>}{available.map(([id, name]) => {
      const latest = (health?.samples ?? []).filter(sample => sample.metric === metric && sample.source_bundle_id === id).map(sample => sample.imported_at).sort().at(-1)
      const received = latest ? new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(latest)) : null
      return <option key={id} value={id}>{name}{received ? ` · received ${received}` : ''}</option>
    })}</select></label><dl className="settings-list compact-source-details">
      <div><dt>Last phone check</dt><dd>{time(stream?.last_acknowledged_at)}</dd></div>
      <div><dt>Coverage</dt><dd>{stream?.is_partial ? 'Partial import · coverage unverified' : 'Coverage unverified'}</dd></div>
      {displayed && <><div><dt>Displayed writer</dt><dd>{displayed.source}</dd></div><div><dt>Reading date</dt><dd>{displayed.day}</dd></div><div><dt>Data received</dt><dd>{displayed.received??'Not available'}</dd></div><div><dt>Days visible</dt><dd>{displayed.daysAvailable}/{displayed.daysRequested}</dd></div>{displayed.reason&&<div><dt>Reading status</dt><dd>{displayed.reason}</dd></div>}</>}
      </dl></div>
    })}</div><p className="muted small">One writer per metric. Sleep uses asleep time on the wake date; resting heart rate uses the latest observation. Active energy excludes resting energy. Missing and overlapping intervals remain unavailable. Huawei history depends on what Huawei exports to Apple Health. Check readable history in Manage phone.</p>
  </section>
}
function sourceOptions(samples: HealthDay['samples'], metric: HealthMetric) {
  return [...new Map(samples.filter(s => s.metric === metric).map(s => [s.source_bundle_id, s.source_name])).entries()]
}
const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 })
function latestSourceDay(samples: HealthDay['samples'], metric: HealthMetric, source: string, timezone: string, today: string) {
  let latestTime=-Infinity
  let latestDay: string|undefined
  for (const sample of samples) {
    if (sample.metric!==metric || sample.source_bundle_id!==source || (metric==='sleep'?!sample.category?.startsWith('asleep_'):sample.value===null)) continue
    const instant=metric==='sleep'?sample.ended_at:sample.started_at
    const time=Date.parse(instant)
    if (time<=latestTime) continue
    const day=localDay(instant,timezone)
    if (day<=today){latestTime=time;latestDay=day}
  }
  return latestDay
}
// Select exactly one writer and one recorded day; do not merge sources or fill gaps.
function latestUsableReading(samples: HealthDay['samples'], metric: HealthMetric, timezone: string, today: string, days: Set<string>, daily: (day: string) => HealthDay | undefined, summarize: (metric:HealthMetric,source:string,day:string)=>ReturnType<typeof healthDailySummary>) {
  for (const day of [...days].sort().reverse()) {
    const data=daily(day)
    if (!data) continue
    const writers=new Map<string,string>()
    for (const sample of data.samples) {
      if (sample.metric!==metric || sample.value===null || localDay(sample.started_at,timezone)!==day) continue
      if (sample.ended_at > (writers.get(sample.source_bundle_id) ?? '')) writers.set(sample.source_bundle_id,sample.ended_at)
    }
    const ordered=[...writers].sort((a,b)=>b[1].localeCompare(a[1])||a[0].localeCompare(b[0]))
    const usable=ordered.find(([source])=>summarize(metric,source,day).value!==null)
    if(usable)return {source:usable[0],day}
  }
  // Fall back to the latest observation while exact daily data is being fetched.
  const latest=samples.filter(s=>s.metric===metric&&s.value!==null&&localDay(s.started_at,timezone)<=today).sort((a,b)=>b.ended_at.localeCompare(a.ended_at))[0]
  return latest ? {source:latest.source_bundle_id,day:localDay(latest.started_at,timezone)} : undefined
}
const formatHealth = (metric: HealthMetric, value: number | null) => value === null ? '—' : metric === 'sleep' ? formatDuration(value) : number.format(value)

export function HealthPanel({ health, timezone, loadDay, loadRange, sources = {}, start, end, configure, children, compact = false, onDiagnostics, sharedCache }: { children?: ReactNode; health?: HealthSnapshot; timezone: string; loadDay?: HealthDayLoader; loadRange?: HealthRangeLoader; sources?: HealthSources; start?: string; end?: string; configure?: () => void; compact?: boolean; onDiagnostics?: (data:HealthDiagnostics)=>void; sharedCache?: React.MutableRefObject<HealthRangeCache> }) {
  const companionCards = Children.toArray(children)
  const today = localDay(new Date().toISOString(), timezone)
  const from = start ?? shiftDay(today, -27), to = end ?? shiftDay(today, 1)
  const days = useMemo(() => dateBuckets([], from, to, timezone, 'day').map(b => b.date).filter(day => day <= today), [from, to, timezone, today])
  // Load today's and each available writer's latest date first, outside the trend window if needed.
  const latestDates = useMemo(() => healthMetrics.flatMap(metric => {
    const available = sourceOptions(health?.samples ?? [], metric)
    if (!sources[metric] && usesAutomaticWriter(metric)) return available.map(([source]) => latestSourceDay(health?.samples ?? [], metric, source, timezone, today))
    const source = sources[metric] || (available.length === 1 ? available[0][0] : '')
    return source ? latestSourceDay(health?.samples ?? [], metric, source, timezone, today) : undefined
  }).filter((day): day is string => !!day), [health?.samples, sources, timezone, today])
  const latestKey = [...new Set(latestDates)].sort().join(',')
  const key = timezone + '/' + JSON.stringify(health?.connections.map(c=>c.id) ?? []) + '/' +
    JSON.stringify((health?.streams.map(stream=>[stream.connection_id,stream.metric,stream.data_revision ?? stream.last_acknowledged_at]) ?? []).sort((a,b)=>String(a[1]).localeCompare(String(b[1]))))
  const localCache = useRef<HealthRangeCache>({key:'',data:new Map()})
  const cache = sharedCache ?? localCache
  const [loaded, setLoaded] = useState<{key:string;data:Map<string,HealthDay>;failed:number;complete:boolean}|null>(null)
  const [retry, setRetry] = useState(0)
  const fallbackHealth = loadRange ? undefined : health
  useEffect(() => {
    if (!loadDay && !loadRange) return
    const controller = new AbortController()
    if (cache.current.key !== key || !loadRange) cache.current = {key,data:new Map()}
    const data = cache.current.data
    const priority = [...new Set([today,...latestDates])].filter(day=>!data.has(day))
    const needed = new Set([today,...latestDates,...days])
    for (const day of data.keys()) if (data.size>400 && !needed.has(day)) data.delete(day)
    const remaining = days.filter(day=>!data.has(day)&&!priority.includes(day))
    const chunks: string[][] = priority.map(day=>[day])
    for (const day of remaining) {
      const last = chunks.at(-1)
      if (loadRange && last && !priority.includes(last[0]) && last.length < 7 && shiftDay(last.at(-1)!,1)===day) last.push(day)
      else chunks.push([day])
    }
    let index=0, failed=0
    const publish = (complete:boolean) => { if (!controller.signal.aborted) setLoaded({key,data:new Map(data),failed,complete}) }
    publish(chunks.length===0)
    const worker = async () => {
      while (index < chunks.length && !controller.signal.aborted) {
        const chunk=chunks[index++]
        try {
          const values=loadRange ? await loadRange(chunk[0],shiftDay(chunk.at(-1)!,1),timezone,controller.signal) : {[chunk[0]]:await loadDay!(chunk[0],timezone,controller.signal)}
          if (controller.signal.aborted) return
          for (const day of chunk) if (values[day]) data.set(day,values[day]); else failed++
        } catch { failed+=chunk.length }
        publish(false)
      }
    }
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    void Promise.all(Array.from({length:Math.min(loadRange?2:4,chunks.length)},worker)).then(()=>{
      publish(true)
      if (failed&&!controller.signal.aborted) retryTimer=setTimeout(()=>setRetry(n=>n+1),60000)
    })
    return ()=>{controller.abort();clearTimeout(retryTimer)}
  // Acknowledgments without sample changes keep the in-memory range valid.
  },[key,from,to,timezone,today,latestKey,loadDay,loadRange,fallbackHealth,retry])
  const ready = (!loadDay&&!loadRange)||loaded?.key===key
  const daily = (day:string) => loadDay||loadRange ? ready?loaded?.data.get(day):undefined : health
  const relevantDays = useMemo(()=>new Set([today,...latestDates,...days]),[today,latestKey,days])
  const samples = useMemo(()=>[...(health?.samples ?? []),...(ready&&loaded?[...loaded.data].filter(([day])=>relevantDays.has(day)).flatMap(([,data])=>data.samples):[])],[health?.samples,ready,loaded,relevantDays])
  // Calculate a source/day once for the life of its immutable day result.
  const summaries = useRef(new WeakMap<HealthDay,Map<string,ReturnType<typeof healthDailySummary>>>())
  const summarizeDay = (metric:HealthMetric,source:string,day:string) => {
    const data=daily(day)
    if(!data)return healthDailySummary([],metric,source,day,timezone)
    let values=summaries.current.get(data)
    if(!values){values=new Map();summaries.current.set(data,values)}
    const id=metric+'/'+source+'/'+day+'/'+timezone
    let value=values.get(id)
    if(!value){value=healthDailySummary(data.samples,metric,source,day,timezone,data.truncated.includes(metric));values.set(id,value)}
    return value
  }
  const latestSync = health?.streams.map(stream=>stream.last_acknowledged_at).filter((value):value is string=>!!value).sort().at(-1)
  const diagnostics: HealthDiagnostics = []
  const cards = healthMetrics.map((metric, index) => {
      const available = sourceOptions(samples, metric)
      const automatic = !sources[metric] && usesAutomaticWriter(metric) ? latestUsableReading(health?.samples??[], metric, timezone, today, relevantDays, daily, summarizeDay) : undefined
      const source = sources[metric] || automatic?.source || (available.length === 1 ? available[0][0] : '')
      const summarize = (day: string) => summarizeDay(metric,source,day)
      const readingDay = automatic?.day ?? (source ? latestSourceDay(health?.samples??[], metric, source, timezone, today) ?? latestSourceDay(samples,metric,source,timezone,today) ?? today : today)
      const summary = summarize(readingDay)
      const readingLabel = readingDay === today ? 'Today' : new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(readingDay + 'T12:00:00Z'))
      const stream = health?.streams.find(s => s.metric === metric)
      const stale = !stream?.last_acknowledged_at || Date.now() - Date.parse(stream.last_acknowledged_at) > 30 * 60000
      const points = days.map(day => ({ day, value: summarize(day).value }))
      const latestRecorded = compact ? undefined : samples.filter(sample => sample.metric === metric && (!source || sample.source_bundle_id === source))
        .map(sample => localDay(metric === 'sleep' ? sample.ended_at : sample.started_at, timezone)).sort().at(-1)
      const evidence = new Set(summary.recordIds)
      const latestImported = daily(readingDay)?.samples.filter(sample=>evidence.has(sample.id)).map(sample=>sample.imported_at).sort().at(-1)
      const importedLabel = latestImported ? new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(latestImported)) : null
      const lastSync = stream?.last_acknowledged_at ? new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(stream.last_acknowledged_at)) : null
      diagnostics.push({metric,source:available.find(([id])=>id===source)?.[1]??(source?'Selected writer unavailable':'Source not selected'),day:readingLabel==='Today'?today:readingDay,received:importedLabel,reason:summary.reason,daysAvailable:points.filter(p=>p.value!==null).length,daysRequested:days.length})
      return <Fragment key={metric}>{companionCards[index]}<article className={`health-card health-${metric}`}>
        <div className="stat-title"><span>{healthLabels[metric]}</span><span className="stat-icon" aria-hidden="true">{metric === 'sleep' ? '☾' : metric === 'resting_heart_rate' ? '♡' : metric === 'steps' ? '↗' : 'ϟ'}</span></div>
        <span className="kpi-day">{readingLabel}</span>
        <strong className="health-value" aria-label={`${healthLabels[metric]} ${readingDay === today ? 'today' : readingDay}: ${formatHealth(metric, summary.value)}`}>{formatHealth(metric, summary.value)}{summary.value !== null && metric !== 'sleep' && <small> {summary.unit === 'count' ? 'steps' : summary.unit}</small>}</strong>
        {!compact && (!source ? <div className="metric-unavailable">
          {available.length > 1 ? <>{available.length} sources available. {configure && <button className="text-button accent" onClick={configure}>Choose source ↗</button>}</> : 'No source records imported'}
        </div> : summary.value === null && <p className="metric-unavailable">{loadDay && !daily(readingDay) && !loaded?.complete ? 'Reading source data…' : summary.reason}</p>)}
        <MetricTrend points={points} label={`${healthLabels[metric]} daily trend`} compact={compact} format={value => value !== null && metric === 'active_energy' ? `${formatHealth(metric, value)} kcal` : formatHealth(metric, value)}/>
        {!compact && summary.value === null && latestRecorded && <p className="metric-latest">{source ? 'Latest record' : 'Latest source record'} · {latestRecorded}</p>}
        {!compact && <><p className="metric-status">{source && readingDay < shiftDay(today, -1) && 'Source readings are old · '}{stream?.is_partial ? 'Partial import · coverage unverified' : 'Unverified coverage'}{stale ? ' · Stale' : ''}</p>
        <p className="metric-provenance">{automatic && 'Automatic · '}{available.find(([id]) => id === source)?.[1] ?? (source ? 'Selected writer unavailable' : 'Source not selected')}</p>
        <p className="metric-provenance">Data received · {importedLabel ?? 'Not yet synced'}</p>
        <details className="metric-details"><summary>Details</summary>
        <p className="kpi-context">{metric === 'sleep' ? 'Asleep · local wake date' : metric === 'resting_heart_rate' ? 'Latest recorded observation on the displayed date' : metric === 'active_energy' ? 'Activity energy on the displayed date · excludes resting energy' : 'Recorded steps on the displayed date'}</p>
        <p className="metric-provenance">Last phone check · {lastSync ?? 'Not yet synced'}</p><p className="muted small">{points.filter(p => p.value !== null).length}/{days.length} days · {from} → {to} (exclusive)</p></details></>}
      </article></Fragment>
    })
  const diagnosticsKey = JSON.stringify(diagnostics)
  useEffect(()=>{onDiagnostics?.(diagnostics)},[diagnosticsKey,onDiagnostics])
  return <section className="panel health-dashboard" aria-label={children ? 'Daily metrics' : 'Apple Health readings'}>
    {!compact && <div className="panel-heading"><div><span className="eyebrow">DAILY SNAPSHOT</span><h2>{children ? 'Daily readings' : 'Latest health readings'} <span className="muted">· {today}</span></h2></div>{configure && <button className="text-button accent" onClick={configure}>Source settings ↗</button>}</div>}
    {!compact && latestSync && <p className="muted small">Phone last checked {new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(latestSync))}</p>}
    {!compact && !health?.connections.length && <p className="notice">Connect Apple Health on your iPhone to see recorded health metrics.</p>}
    {!compact && (loadDay || loadRange) && (!ready || !loaded?.complete) && <p role="status" className="muted">Updating readings and trends…</p>}
    {!compact && ready && !!loaded?.failed && <p role="alert" className="notice warning">Some dates could not be loaded. Their values are unavailable; Automatic checks will retry.</p>}
    <div className="health-cards">{cards}{companionCards.slice(healthMetrics.length)}</div>
    {!compact && <p className="muted small">Today is in progress. Older readings show their recorded date · {timezone} · Gaps are unknown, never zero. One writer per metric; ambiguous intervals remain unavailable.</p>}
  </section>
}
