import { useState, type ReactNode } from 'react'
import type { Workout } from '../../../packages/contracts/browser'
import { dateBuckets, localDay, recordedExternalLoadKg, shiftDay, trainingSummary, type MetricOptions } from '../../../packages/metrics/training'
import { formatDuration } from './TrainingMetrics'
import { UiIcon } from './UiIcon'

const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 })
const dateLabel = (day: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'))

/** Read-only Overview: the caller owns identity, filtering and navigation. */
export function AthleteOverview({ workouts, timezone, start, end, options, incomplete, connected, recent, selectDates, openWorkouts }: {
  workouts: Workout[]; timezone: string; start: string; end: string; options: MetricOptions; incomplete: boolean; connected: boolean;
  recent: ReactNode; selectDates: (from: string, to: string) => void; openWorkouts: () => void;
}) {
  const metrics = trainingSummary(workouts, options)
  const weeks = dateBuckets(workouts, start, end, timezone, 'week', options)
  const max = Math.max(1, ...weeks.map(w => w.workoutCount))
  const today = localDay(new Date().toISOString(), timezone)
  const unknown = !connected || (incomplete && !workouts.length)
  return <section className="athlete-overview" aria-label="Training overview">
    <div className="athlete-summary-grid">
      <article className="summary-card"><div className="summary-label">Workouts<UiIcon name="workouts"/></div><strong>{unknown ? '—' : number.format(metrics.workoutCount)}</strong><p>{!connected ? 'Connect Hevy to see your history' : incomplete ? 'Observed sessions · partial coverage' : 'Recorded in your selected interval'}</p><div className="summary-foot"><span className="series-dot"/>Hevy · distinct workout records</div></article>
      <article className="summary-card sets-summary"><div className="summary-label">Logged working sets<UiIcon name="sets"/></div><strong>{unknown ? '—' : number.format(metrics.loggedWorkingSets)}</strong><p>Normal, failure and dropset rows</p><div className="summary-foot">{metrics.warmupSets} warmups excluded · {metrics.unknownTypeSets} unknown types</div></article>
      <article className="summary-card time-summary"><div className="summary-label">Workout time<span className="metric-unit">ELAPSED</span></div><strong>{formatDuration(metrics.durationSeconds)}</strong><p>Session time, including rests</p><div className="summary-foot">{metrics.knownDurations} recorded · {metrics.missingDurations} unavailable{options.exerciseId ? ' · whole sessions' : ''}</div></article>
    </div>
    <div className="athlete-content-grid">
      <section className="panel athlete-frequency" aria-label="Weekly workout frequency">
        <div className="panel-heading"><div><h2>Weekly workout frequency</h2><p>Monday start · {timezone}</p></div><span className="chart-legend"><span className="series-dot"/>Workouts</span></div>
        {!weeks.length ? <div className="empty"><p>Choose a valid interval of up to one year.</p></div> : <>
          <div className="weekly-chart" role="group" aria-label="Workouts by week">
            <div className="weekly-axis" aria-hidden="true"><span>{max}</span><span>{number.format(max / 2)}</span><span>0</span></div>
            <div className="weekly-columns">{weeks.map(week => {
              const isUnknown = (incomplete || !connected) && !week.workoutCount
              const partial = week.partialPeriod || week.end > today
              const label = `${dateLabel(week.date)}: ${isUnknown ? 'unknown; no imported records' : `${week.workoutCount} recorded workouts`}${partial ? ' · partial week' : ''}${incomplete ? ' · incomplete coverage' : ''}`
              return <button className={`week-column ${isUnknown ? 'unknown-week' : ''}`} key={week.date} title={label} aria-label={label} onClick={() => selectDates(week.start, week.end)}>
                <span className="week-value">{isUnknown ? '—' : week.workoutCount}</span>
                <span className="week-track"><span className={`week-bar ${partial ? 'partial-bar' : ''}`} style={{ height: `${week.workoutCount / max * 100}%` }}/></span>
                <span className="week-label">{dateLabel(week.date)}{partial && <span aria-label="partial week"> *</span>}</span>
              </button>
            })}</div>
          </div>
          <p className="chart-note">Select a week to explore its sessions. * Partial week.{incomplete && ' Coverage incomplete; empty weeks are unknown.'}</p>
          <details className="chart-data"><summary>View weekly data</summary><div className="table-scroll"><table><caption>Weekly imported workout counts · {timezone}</caption><thead><tr><th>Week starts</th><th>Recorded workouts</th><th>Coverage</th></tr></thead><tbody>{weeks.map(w => <tr key={w.date}><td>{w.date}</td><td>{!w.workoutCount && (incomplete || !connected) ? 'Unknown' : w.workoutCount}</td><td>{incomplete || !connected ? 'Incomplete' : 'Imported history'}{(w.partialPeriod || w.end > today) && ' · partial week'}</td></tr>)}</tbody></table></div></details>
        </>}
      </section>
      <div className="athlete-recent">{recent}</div>
      <ExerciseHistory workouts={workouts} timezone={timezone} selectedExercise={options.exerciseId}/>
    </div>
    {!workouts.length && <div className="overview-empty"><h2>{connected ? 'No workouts in this interval' : 'Your training history starts with a connection'}</h2><p>{!connected ? 'Connect Hevy in Settings to import your recorded workouts.' : incomplete ? 'The import is incomplete. An empty interval does not establish zero activity.' : 'No imported sessions match these filters. Try another date range.'}</p><button className="secondary" onClick={openWorkouts}>Explore workout history <UiIcon name="arrow"/></button></div>}
    <p className="overview-provenance">Hevy · imported source records · {start} to {shiftDay(end, -1)} · {timezone}{incomplete ? ' · partial coverage' : ' · today is still in progress'}</p>
  </section>
}

function ExerciseHistory({ workouts, timezone, selectedExercise }: { workouts: Workout[]; timezone: string; selectedExercise?: string }) {
  const [choice, setChoice] = useState('')
  const [metric, setMetric] = useState<'load' | 'reps' | 'sets'>('load')
  const [focused, setFocused] = useState<string | null>(null)
  const templates = [...new Map(workouts.flatMap(w => w.workout_exercises.map(e => [e.catalog_id, e.name] as const))).entries()]
  const id = selectedExercise ?? (templates.some(([key]) => key === choice) ? choice : templates[0]?.[0])
  const sessions = [...workouts].sort((a, b) => a.started_at.localeCompare(b.started_at))
  const observations = sessions.flatMap(w => {
    const exercises = w.workout_exercises.filter(e => e.catalog_id === id)
    const day = localDay(w.started_at, timezone)
    if (metric === 'sets') return exercises.length ? [{ key: w.id, day, value: trainingSummary([w], { exerciseId: id }).loggedWorkingSets, detail: `${w.name} · normal/failure/dropset rows` }] : []
    return exercises.flatMap(e => e.workout_sets.filter(s => ['normal', 'failure', 'dropset'].includes(s.source_type)).map(s => {
      const raw = metric === 'reps' ? s.repetitions : recordedExternalLoadKg(s, e)
      const value = typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && (metric !== 'reps' || Number.isInteger(raw)) ? raw : null
      return { key: `${w.id}/${e.id}/${s.source_position}`, day, value, detail: `${w.name} · set ${s.source_position + 1} · ${s.source_type} · ${s.load_semantics}${metric === 'load' && raw === undefined ? ' · unsupported load semantics' : ''}` }
    }))
  })
  const points = observations.slice(-80)
  const unit = metric === 'load' ? 'kg' : metric === 'reps' ? 'reps' : 'sets'
  const format = (value: number | null) => value === null ? 'Not available' : `${number.format(value)} ${value === 1 && unit !== 'kg' ? unit.slice(0, -1) : unit}`
  const max = Math.max(1, ...points.flatMap(p => p.value === null ? [] : [p.value]))
  const selected = points.find(p => `${id}/${metric}/${p.key}` === focused) ?? points.at(-1)
  const firstDate = Date.parse(points[0]?.day ?? '')
  const dateSpan = Date.parse(points.at(-1)?.day ?? '') - firstDate
  return <section className="panel athlete-exercise" aria-label="Exercise history">
    <div className="panel-heading"><div><h2>Exercise history</h2><p>Individual recorded observations · Hevy</p></div><span className="exercise-series-label"><span className="series-dot"/>{unit}</span></div>
    <div className="exercise-chart-controls"><label className="full-select"><span>Exercise</span><select aria-label="Inspect exercise" value={id ?? ''} disabled={!!selectedExercise} onChange={e => setChoice(e.target.value)}>{templates.length ? templates.map(([key, name]) => <option key={key} value={key}>{name}</option>) : <option value="">No exercises in this interval</option>}</select></label><div className="segmented compact" aria-label="Exercise metric">{(['load', 'reps', 'sets'] as const).map(value => <button aria-pressed={metric === value} key={value} onClick={() => setMetric(value)}>{value === 'load' ? 'Load' : value === 'reps' ? 'Reps' : 'Sets'}</button>)}</div></div>
    {!points.length ? <div className="empty"><p>No recorded working sets for this exercise and interval.</p></div> : <>
      <div className="observation-readout" aria-live="polite"><strong>{selected ? format(selected.value) : '—'}</strong><span>{selected && `${dateLabel(selected.day)} · ${selected.detail}`}</span></div>
      <div className="observation-chart" role="group" aria-label={`${metric === 'load' ? 'Recorded external load' : metric === 'reps' ? 'Recorded repetitions' : 'Logged working sets'} by date`}>
        <div className="observation-axis" aria-hidden="true"><span>{number.format(max)}</span><span>{number.format(max / 2)}</span><span>0</span></div>
        <div className="observation-plot">{points.map(p => <button key={p.key} className={`observation-point ${p.value === null ? 'missing-point' : ''}`} style={{ left: `${dateSpan ? 4 + (Date.parse(p.day) - firstDate) / dateSpan * 92 : 50}%`, bottom: p.value === null ? '-22px' : `calc(${p.value / max * 100}% - 22px)` }} aria-label={`${p.day}: ${format(p.value)} · ${p.detail}`} aria-pressed={p === selected} onClick={() => setFocused(`${id}/${metric}/${p.key}`)} onFocus={() => setFocused(`${id}/${metric}/${p.key}`)}>{p.value === null && <span aria-hidden="true">—</span>}</button>)}</div>
      </div>
      <div className="observation-dates"><span>{dateLabel(points[0].day)}</span><span>{dateLabel(points.at(-1)!.day)}</span></div>
      <p className="chart-note">{metric === 'load' ? 'Compatible external loads only. Bodyweight, assisted and unknown loads stay unavailable.' : metric === 'reps' ? 'Recorded repetitions per working set. Missing repetitions remain unavailable.' : 'Logged normal, failure and dropset rows, grouped by session.'} Warmups excluded. Same-date observations may overlap; all values are listed below. {points.length < observations.length && 'Chart shows the latest 80 observations.'}</p>
      <details className="chart-data"><summary>View all exercise observations ({observations.length})</summary><div className="table-scroll"><table><caption>Recorded {metric} · {timezone} · missing values are unavailable</caption><thead><tr><th>Local date</th><th>Value</th><th>Source detail</th></tr></thead><tbody>{observations.map(p => <tr key={p.key}><td>{p.day}</td><td>{format(p.value)}</td><td>{p.detail}</td></tr>)}</tbody></table></div></details>
    </>}
  </section>
}
