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
      return <label className="health-source" key={metric}>{healthLabels[metric]}<select aria-label={`${healthLabels[metric]} source`} value={sources[metric] ?? ''} onChange={e => onChange({ ...sources, [metric]: e.target.value })}><option value="">{available.length === 1 ? `Automatic · ${available[0][1]}` : 'Choose a source'}</option>{available.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
    })}</div><p className="muted small">Multiple writers are never combined. Source discovery is limited to recently imported records. Choices clear on sign-out.</p>
  </section>
}
function sourceOptions(samples: HealthDay['samples'], metric: HealthMetric) {
  return [...new Map(samples.filter(s => s.metric === metric).map(s => [s.source_bundle_id, s.source_name])).entries()]
}
const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 })
const formatHealth = (metric: HealthMetric, value: number | null) => value === null ? '—' : metric === 'sleep' ? formatDuration(value) : number.format(value)

export function HealthPanel({ health, timezone, loadDay, sources = {}, start, end, configure, children }: { children?: ReactNode; health?: HealthSnapshot; timezone: string; loadDay?: HealthDayLoader; sources?: HealthSources; start?: string; end?: string; configure?: () => void }) {
  const companionCards = Children.toArray(children)
  const today = localDay(new Date().toISOString(), timezone)
  const from = start ?? shiftDay(today, -27), to = end ?? shiftDay(today, 1)
  const days = dateBuckets([], from, to, timezone, 'day').map(b => b.date).filter(day => day <= today)
  const [loaded, setLoaded] = useState<{ key: string; data: Map<string, HealthDay>; failed: number } | null>(null)
  const key = `${from}/${to}/${timezone}/${today}`
  useEffect(() => {
    if (!loadDay) return
    const controller = new AbortController()
    const dates = [...new Set([today, ...days])]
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
  }, [from, to, timezone, today, loadDay, health])
  const ready = !loadDay || loaded?.key === key
  const daily = (day: string) => loadDay ? ready ? loaded?.data.get(day) : undefined : health
  const samples = [...(health?.samples ?? []), ...(ready && loaded ? [...loaded.data.values()].flatMap(d => d.samples) : [])]
  return <section className="panel health-dashboard" aria-label={children ? 'Daily metrics' : 'Apple Health readings'}>
    <div className="panel-heading"><div><span className="eyebrow">DAILY SNAPSHOT</span><h2>{children ? 'Today in view' : 'Health today'} <span className="muted">· {today}</span></h2></div>{configure && <button className="text-button accent" onClick={configure}>Source settings ↗</button>}</div>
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
      const summary = summarize(today)
      const stream = health?.streams.find(s => s.metric === metric)
      const stale = !stream?.last_acknowledged_at || Date.now() - Date.parse(stream.last_acknowledged_at) > 30 * 60000
      const points = days.map(day => ({ day, value: summarize(day).value }))
      return <Fragment key={metric}>{companionCards[index]}<article className={`health-card health-${metric}`}>
        <div className="stat-title"><span>{healthLabels[metric]}{metric === 'active_energy' ? ' · kcal' : ''}</span><span className="stat-icon" aria-hidden="true">{metric === 'sleep' ? '☾' : metric === 'resting_heart_rate' ? '♡' : metric === 'steps' ? '↗' : 'ϟ'}</span></div>
        <span className="kpi-day">TODAY</span>
        <strong className="health-value" aria-label={`${healthLabels[metric]} today: ${formatHealth(metric, summary.value)}`}>{formatHealth(metric, summary.value)}{summary.value !== null && metric !== 'sleep' && <small> {summary.unit === 'count' ? 'steps' : summary.unit}</small>}</strong>
        <p className="kpi-context">{!source ? 'Choose a writer in Settings' : summary.value === null ? summary.reason : metric === 'sleep' ? 'Asleep · local wake date' : metric === 'resting_heart_rate' ? 'Latest recorded observation today' : metric === 'active_energy' ? 'Activity energy burned today · excludes resting energy' : 'Today · recorded so far'}</p>
        <MetricTrend points={points} label={`${healthLabels[metric]} daily trend`} format={value => value !== null && metric === 'active_energy' ? `${formatHealth(metric, value)} kcal` : formatHealth(metric, value)}/>
        <div className="trend-footer"><span>{days[0] ?? from} → {days.at(-1) ?? to}</span><span>{points.filter(p => p.value !== null).length}/{days.length} days</span></div>
        <p className="metric-provenance">{available.find(([id]) => id === source)?.[1] ?? (source ? 'Selected writer unavailable' : 'Source not selected')}</p>
        <p className="health-quality">{stream?.is_partial ? 'Partial import · coverage unverified' : 'Imported records · coverage unverified'}{stale ? ' · Stale / not synced' : ''}</p>
      </article></Fragment>
    })}{companionCards.slice(healthMetrics.length)}</div>
    <p className="muted small">Today is in progress · {timezone} · Gaps are unknown, never zero. One writer per metric; ambiguous intervals remain unavailable.</p>
  </section>
}
