import { Children, Fragment, useEffect, useState, type ReactNode } from 'react'
import type { HealthDay, HealthDayLoader, HealthSnapshot } from '../../../packages/contracts/health-browser'
import { healthMetrics, type HealthMetric } from '../../../packages/contracts/apple-health'
import { healthDailySummary, healthLabels } from '../../../packages/metrics/health'
import { dateBuckets, localDay, shiftDay } from '../../../packages/metrics/training'
import { formatDuration } from './TrainingMetrics'
import { MetricTrend } from './MetricTrend'

export type HealthSources = Partial<Record<HealthMetric, string>>
export function HealthSourceSettings({ health, sources, onChange }: { health?: HealthSnapshot; sources: HealthSources; onChange: (sources: HealthSources) => void }) {
  return <section className="panel"><div className="panel-heading"><div><h2>Health data sources</h2><p>Choose one writer per metric. Choices apply across Health and the cockpit for this session.</p></div></div>
    <div className="source-settings">{healthMetrics.map(metric => {
      const available = sourceOptions(health?.samples ?? [], metric)
      return <label className="health-source" key={metric}>{healthLabels[metric]}<select aria-label={`${healthLabels[metric]} source`} value={sources[metric] ?? ''} onChange={e => onChange({ ...sources, [metric]: e.target.value })}><option value="">{available.length === 1 ? `Automatic · ${available[0][1]}` : 'Choose a source'}</option>{available.map(([id, name]) => {
      const latest = (health?.samples ?? []).filter(sample => sample.metric === metric && sample.source_bundle_id === id).map(sample => sample.ended_at).sort().at(-1)
      return <option key={id} value={id}>{name}{latest ? ` · ${latest.slice(0, 10)} UTC` : ''}</option>
    })}</select></label>
    })}</div><p className="muted small">Multiple writers are never combined. Source discovery is limited to recently imported records. Choices clear on sign-out.</p>
  </section>
}
function sourceOptions(samples: HealthDay['samples'], metric: HealthMetric) {
  return [...new Map(samples.filter(s => s.metric === metric).map(s => [s.source_bundle_id, s.source_name])).entries()]
}
const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 })
function latestSourceDay(samples: HealthDay['samples'], metric: HealthMetric, source: string, timezone: string, today: string) {
  return samples.filter(sample => sample.metric === metric && sample.source_bundle_id === source)
    .map(sample => localDay(metric === 'sleep' ? sample.ended_at : sample.started_at, timezone))
    .filter(day => day <= today).sort().at(-1)
}
const formatHealth = (metric: HealthMetric, value: number | null) => value === null ? '—' : metric === 'sleep' ? formatDuration(value) : number.format(value)

export function HealthPanel({ health, timezone, loadDay, sources = {}, start, end, configure, children }: { children?: ReactNode; health?: HealthSnapshot; timezone: string; loadDay?: HealthDayLoader; sources?: HealthSources; start?: string; end?: string; configure?: () => void }) {
  const companionCards = Children.toArray(children)
  const today = localDay(new Date().toISOString(), timezone)
  const from = start ?? shiftDay(today, -27), to = end ?? shiftDay(today, 1)
  const days = dateBuckets([], from, to, timezone, 'day').map(b => b.date).filter(day => day <= today)
  // Discover the latest retained date independently of the selected trend window.
  const latestDates = healthMetrics.map(metric => {
    const available = sourceOptions(health?.samples ?? [], metric)
    const source = sources[metric] || (available.length === 1 ? available[0][0] : '')
    return source ? latestSourceDay(health?.samples ?? [], metric, source, timezone, today) : undefined
  }).filter((day): day is string => !!day)
  const latestKey = [...new Set(latestDates)].sort().join(',')
  const [loaded, setLoaded] = useState<{ key: string; data: Map<string, HealthDay>; failed: number } | null>(null)
  const key = `${from}/${to}/${timezone}/${today}/${latestKey}`
  useEffect(() => {
    if (!loadDay) return
    const controller = new AbortController()
    const dates = [...new Set([today, ...latestDates, ...days])]
    const data = new Map<string, HealthDay>()
    let index = 0, failed = 0
    // Bound parallel requests; each date uses the existing paginated, owner-scoped loader.
    const worker = async () => {
      while (index < dates.length && !controller.signal.aborted) {
        const day = dates[index++]
        try { data.set(day, await loadDay(day, timezone, controller.signal)) }
        catch { failed++ }
      }
    }
    void Promise.all(Array.from({ length: Math.min(4, dates.length) }, worker)).then(() => {
      if (!controller.signal.aborted) setLoaded({ key, data, failed })
    })
    return () => controller.abort()
  // Dates derive from the range; refresh when the authorized snapshot changes.
  }, [from, to, timezone, today, latestKey, loadDay, health])
  const ready = !loadDay || loaded?.key === key
  const latestSync = health?.streams.map(stream => stream.last_acknowledged_at).filter((value): value is string => !!value).sort().at(-1)
  const daily = (day: string) => loadDay ? ready ? loaded?.data.get(day) : undefined : health
  const samples = [...(health?.samples ?? []), ...(ready && loaded ? [...loaded.data.values()].flatMap(d => d.samples) : [])]
  return <section className="panel health-dashboard" aria-label={children ? 'Daily metrics' : 'Apple Health readings'}>
    <div className="panel-heading"><div><span className="eyebrow">DAILY SNAPSHOT</span><h2>{children ? 'Daily readings' : 'Latest health readings'} <span className="muted">· {today}</span></h2></div>{configure && <button className="text-button accent" onClick={configure}>Source settings ↗</button>}</div>
    {latestSync && <p className="muted small">Phone last checked {new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(latestSync))}</p>}
    {!health?.connections.length && <p className="notice">Pair the iPhone companion and sync to see recorded health metrics.</p>}
    {!ready && <p role="status" className="muted">Loading daily readings and trends…</p>}
    {ready && !!loaded?.failed && <p role="alert" className="notice warning">Some dates could not be loaded. Their values are unavailable; refresh to retry.</p>}
    <div className="health-cards">{healthMetrics.map((metric, index) => {
      const available = sourceOptions(samples, metric)
      const source = sources[metric] || (available.length === 1 ? available[0][0] : '')
      const summarize = (day: string) => {
        const data = daily(day)
        return healthDailySummary(data?.samples ?? [], metric, source, day, timezone, data?.truncated.includes(metric))
      }
      const readingDay = source ? latestSourceDay(samples, metric, source, timezone, today) ?? today : today
      const summary = summarize(readingDay)
      const readingLabel = readingDay === today ? 'Today' : new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(readingDay + 'T12:00:00Z'))
      const stream = health?.streams.find(s => s.metric === metric)
      const stale = !stream?.last_acknowledged_at || Date.now() - Date.parse(stream.last_acknowledged_at) > 30 * 60000
      const points = days.map(day => ({ day, value: summarize(day).value }))
      const latestRecorded = samples.filter(sample => sample.metric === metric && (!source || sample.source_bundle_id === source))
        .map(sample => localDay(metric === 'sleep' ? sample.ended_at : sample.started_at, timezone)).sort().at(-1)
      const lastSync = stream?.last_acknowledged_at ? new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(stream.last_acknowledged_at)) : null
      return <Fragment key={metric}>{companionCards[index]}<article className={`health-card health-${metric}`}>
        <div className="stat-title"><span>{healthLabels[metric]}</span><span className="stat-icon" aria-hidden="true">{metric === 'sleep' ? '☾' : metric === 'resting_heart_rate' ? '♡' : metric === 'steps' ? '↗' : 'ϟ'}</span></div>
        <span className="kpi-day">{readingLabel}</span>
        <strong className="health-value" aria-label={`${healthLabels[metric]} ${readingDay === today ? 'today' : readingDay}: ${formatHealth(metric, summary.value)}`}>{formatHealth(metric, summary.value)}{summary.value !== null && metric !== 'sleep' && <small> {summary.unit === 'count' ? 'steps' : summary.unit}</small>}</strong>
        {!source ? <div className="metric-unavailable">
          {available.length > 1 ? <>{available.length} sources available. {configure && <button className="text-button accent" onClick={configure}>Choose source ↗</button>}</> : 'No source records imported'}
        </div> : summary.value === null && <p className="metric-unavailable">{summary.reason}</p>}
        <MetricTrend points={points} label={`${healthLabels[metric]} daily trend`} format={value => value !== null && metric === 'active_energy' ? `${formatHealth(metric, value)} kcal` : formatHealth(metric, value)}/>
        {summary.value === null && latestRecorded && <p className="metric-latest">{source ? 'Latest record' : 'Latest source record'} · {latestRecorded}</p>}
        <p className="metric-status">{stream?.is_partial ? 'Partial' : 'Unverified coverage'}{stale ? ' · Stale' : ''}</p>
        <details className="metric-details"><summary>Details</summary>
        <p className="kpi-context">{metric === 'sleep' ? 'Asleep · local wake date' : metric === 'resting_heart_rate' ? 'Latest recorded observation on the displayed date' : metric === 'active_energy' ? 'Activity energy on the displayed date · excludes resting energy' : 'Recorded steps on the displayed date'}</p>
        <p className="metric-provenance">{available.find(([id]) => id === source)?.[1] ?? (source ? 'Selected writer unavailable' : 'Source not selected')}</p>
        <p className="metric-provenance">Last phone check · {lastSync ?? 'Not yet synced'}</p><p className="health-quality">{stream?.is_partial ? 'Partial import · coverage unverified' : 'Imported records · coverage unverified'}{stale ? ' · Stale / not synced' : ''}</p><p className="muted small">{points.filter(p => p.value !== null).length}/{days.length} days · {from} → {to} (exclusive)</p></details>
      </article></Fragment>
    })}{companionCards.slice(healthMetrics.length)}</div>
    <p className="muted small">Today is in progress. Older readings show their recorded date · {timezone} · Gaps are unknown, never zero. One writer per metric; ambiguous intervals remain unavailable.</p>
  </section>
}
