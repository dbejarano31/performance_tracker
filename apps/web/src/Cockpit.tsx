import { HealthPanel, type HealthSources } from './HealthPanel'
import type { HealthDayLoader, HealthSnapshot } from '../../../packages/contracts/health-browser'
import { useEffect, useState, type ReactNode } from 'react'
import type { Workout } from '../../../packages/contracts/browser'
import { dateBuckets, trainingSummary, type MetricOptions } from '../../../packages/metrics/training'
import { formatDuration, formatVolume, FrequencyByDate, WorkoutTrend } from './TrainingMetrics'

import { MetricTrend } from './MetricTrend'

// Only display preferences live here. Never persist records, account IDs or filters.
function readPreference(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null }
}
function savePreference(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* Preferences still work in memory. */ }
}
export function ThemeControl() {
  const [theme, setTheme] = useState<'dark' | 'light' | 'system'>(() => {
    const saved = readPreference('pt-theme'); return saved === 'light' || saved === 'dark' ? saved : 'system'
  })
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    const apply = () => { document.documentElement.dataset.theme = theme === 'system' ? media?.matches ? 'dark' : 'light' : theme }
    apply(); savePreference('pt-theme', theme); media?.addEventListener('change', apply)
    return () => media?.removeEventListener('change', apply)
  }, [theme])
  return <label className="theme-control"><span aria-hidden="true">◐</span><select aria-label="Color theme" value={theme} onChange={e => setTheme(e.target.value as typeof theme)}><option value="system">System theme</option><option value="dark">Dark theme</option><option value="light">Light theme</option></select></label>
}
const widgets = [
  { id: 'sessions', label: 'Recorded workouts', kind: 'stat' },
  { id: 'volume', label: 'External-load volume', kind: 'stat' },
  { id: 'time', label: 'Workout time', kind: 'stat' },
  { id: 'health', label: 'Apple Health readings', kind: 'panel' },
  { id: 'trend', label: 'Session trends', kind: 'panel' },
  { id: 'recent', label: 'Recent sessions', kind: 'panel' },
  { id: 'records', label: 'Exercise records', kind: 'panel' },
] as const
const defaults = widgets.map(w => w.id)
type WidgetId = typeof defaults[number]
type Layout = { order: WidgetId[]; hidden: WidgetId[] }
function loadLayout(): Layout {
  const saved = readPreference('pt-cockpit-v1') as Partial<Layout> | null
  const valid = (value: unknown): value is WidgetId => defaults.includes(value as WidgetId)
  const order = Array.isArray(saved?.order) ? [...new Set(saved.order.filter(valid))] : []
  return { order: [...order, ...defaults.filter(id => !order.includes(id))], hidden: Array.isArray(saved?.hidden) ? saved.hidden.filter(valid) : [] }
}
export function Cockpit({ todayWorkouts, sources, configureSources, workouts, options, incomplete, timezone, start, end, selectDates, selectWorkout, recent, records, health, loadHealthDay }: {
  todayWorkouts: Workout[]; sources: HealthSources; configureSources: () => void; health?: HealthSnapshot; loadHealthDay?: HealthDayLoader; workouts: Workout[]; options: MetricOptions; incomplete: boolean; timezone: string; start: string; end: string;
  selectDates: (from: string, to: string) => void; selectWorkout: (id: string) => void; recent: ReactNode; records: ReactNode;
}) {
  const [layout, setLayout] = useState(loadLayout)
  const [editing, setEditing] = useState(false)
  const metrics = trainingSummary(todayWorkouts, options)
  const buckets = dateBuckets(workouts, start, end, timezone, 'day', options)
  const trends = {
    volume: { points: buckets.map(b => ({ day: b.date, value: b.volumeKgReps })), format: formatVolume },
    time: { points: buckets.map(b => ({ day: b.date, value: b.durationSeconds })), format: formatDuration },
  }
  const update = (next: Layout) => { setLayout(next); savePreference('pt-cockpit-v1', next) }
  const neighbor = (id: WidgetId, direction: number) => {
    const kind = widgets.find(w => w.id === id)!.kind
    const group = layout.order.filter(item => widgets.find(w => w.id === item)!.kind === kind)
    return group[group.indexOf(id) + direction]
  }
  const move = (id: WidgetId, direction: number) => {
    const other = neighbor(id, direction)
    if (!other) return
    const order = [...layout.order], index = order.indexOf(id), target = order.indexOf(other)
    order[index] = other; order[target] = id; update({ ...layout, order })
  }
  const visible = (kind: 'stat' | 'panel') => layout.order.filter(id => !layout.hidden.includes(id) && widgets.find(w => w.id === id)?.kind === kind)
  const statValues = {
    volume: [formatVolume(metrics.volumeKgReps), `${metrics.excludedSets} excluded sets · ${options.includeWarmups ? 'warmups included' : 'working sets'}`, '⌁'],
    time: [formatDuration(metrics.durationSeconds), `${metrics.knownDurations} timed · ${metrics.missingDurations} unavailable`, '◷'],
  }
  const panels: Partial<Record<WidgetId, ReactNode>> = {
    trend: <WorkoutTrend workouts={workouts} timezone={timezone} options={options} select={selectWorkout}/>,
    recent, records,
  }
  const trainingCards = visible('stat').map(id => {
    if (id === 'sessions') return <div className="calendar-kpi" key={id}><FrequencyByDate workouts={workouts} start={start} end={end} timezone={timezone} incomplete={incomplete} options={options} select={selectDates}/></div>
    const [value, caption, icon] = statValues[id as keyof typeof statValues]
    const trend = trends[id as keyof typeof trends]
    return <section className={`stat stat-${id} training-totals`} key={id}><div className="stat-title"><span>{widgets.find(w => w.id === id)!.label}</span><span className="stat-icon" aria-hidden="true">{icon}</span></div><span className="kpi-day">Today</span><strong>{value}</strong><MetricTrend points={trend.points} label={`${widgets.find(w => w.id === id)!.label} daily trend`} format={trend.format}/>{incomplete && <p className="metric-status">Partial coverage</p>}<details className="metric-details"><summary>Details</summary><p className="kpi-context">{caption}</p><p className="metric-provenance">Hevy · imported records</p><p className="health-quality">{incomplete ? 'Partial coverage' : 'Recorded history'} · Today in progress</p><p className="muted small">{start} → {end} (exclusive)</p></details></section>
  })
  return <>
    <div className="cockpit-toolbar"><button className="secondary" aria-expanded={editing} aria-controls="cockpit-customizer" onClick={() => setEditing(!editing)}>⚙ Customize cockpit</button></div>
    {editing && <section className="panel customizer" id="cockpit-customizer" aria-label="Customize cockpit"><div className="panel-heading"><div><h2>Make room for what matters</h2><p>Choose your metrics and panel order. Saved in this browser.</p></div><button className="text-button" onClick={() => update({ order: [...defaults], hidden: [] })}>Reset layout</button></div><div className="widget-options">{layout.order.map(id => <div className="widget-option" key={id}><label><input type="checkbox" checked={!layout.hidden.includes(id)} onChange={() => update({ ...layout, hidden: layout.hidden.includes(id) ? layout.hidden.filter(item => item !== id) : [...layout.hidden, id] })}/>{widgets.find(w => w.id === id)!.label}</label><div><button className="text-button" disabled={!neighbor(id, -1)} aria-label={`Move ${widgets.find(w => w.id === id)!.label} earlier`} onClick={() => move(id, -1)}>↑</button><button className="text-button" disabled={!neighbor(id, 1)} aria-label={`Move ${widgets.find(w => w.id === id)!.label} later`} onClick={() => move(id, 1)}>↓</button></div></div>)}</div><button className="primary" onClick={() => setEditing(false)}>Done</button></section>}
    {!layout.hidden.includes('health') ? <HealthPanel sources={sources} configure={configureSources} start={start} end={end} loadDay={loadHealthDay} health={health} timezone={timezone}>{trainingCards}</HealthPanel> : <div className="health-cards unified-kpis">{trainingCards}</div>}
    <div className="cockpit-panels">{visible('panel').filter(id => id !== 'health').map(id => <div className={`cockpit-widget widget-${id}`} key={id}>{panels[id]}</div>)}</div>
    {layout.hidden.length === defaults.length && <section className="panel empty"><h2>A clear deck.</h2><p>Choose Customize cockpit to add your metrics and panels.</p></section>}
  </>
}
