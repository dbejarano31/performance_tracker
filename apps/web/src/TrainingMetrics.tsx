import { Fragment, useState } from 'react'
import type { Workout } from '../../../packages/contracts/browser'
import { dateBuckets, localDay, trainingSummary, workoutDurationSeconds, workoutVolume, type MetricOptions, type Volume } from '../../../packages/metrics/training'

const amount = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 })
export const formatVolume = (value: number | null) => value === null ? '—' : `${amount.format(value)} kg × reps`
export function formatDuration(seconds: number | null): string {
  if (seconds === null) return '—'
  const rounded = Math.round(seconds)
  const hours = Math.floor(rounded / 3600), minutes = Math.floor((rounded % 3600) / 60), remainder = rounded % 60
  return hours ? `${hours}h ${minutes}m` : minutes ? `${minutes} min${remainder ? ` ${remainder}s` : ''}` : `${remainder}s`
}
function Stat({ label, value, caption }: { label: string; value: string; caption: string }) {
  return <section className="stat"><span>{label}</span><strong>{value}</strong><p>{caption}</p></section>
}
export function TrainingTotals({ workouts, options, incomplete }: { workouts: Workout[]; options: MetricOptions; incomplete: boolean }) {
  const metrics = trainingSummary(workouts, options)
  return <div className="stats-grid training-totals">
    <Stat label="RECORDED WORKOUTS" value={String(metrics.workoutCount)} caption={incomplete ? 'Visible records · partial coverage' : 'In your selected interval'}/>
    <Stat label="EXTERNAL-LOAD VOLUME" value={formatVolume(metrics.volumeKgReps)} caption={`${metrics.eligibleSets} eligible sets · ${metrics.excludedSets} excluded${options.includeWarmups ? ' · warmups included' : ' · working sets'}`}/>
    <Stat label="WORKOUT TIME" value={formatDuration(metrics.durationSeconds)} caption={`${metrics.knownDurations} timed sessions · ${metrics.missingDurations} unavailable${options.exerciseId ? ' · whole-session time' : ' · elapsed, including rests'}`}/>
  </div>
}
export function FrequencyByDate({ workouts, timezone, start, end, incomplete, options, select }: { workouts: Workout[]; timezone: string; start: string; end: string; incomplete: boolean; options: MetricOptions; select: (start: string, end: string) => void }) {
  const [granularity, setGranularity] = useState<'day' | 'week'>('day')
  const buckets = dateBuckets(workouts, start, end, timezone, granularity, options)
  const max = Math.max(1, ...buckets.map(b => b.workoutCount))
  const monthLabel = (day: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'))
  return <section className="panel frequency-panel">
    <div className="panel-heading"><div><h2>Recorded workouts</h2><p>Session start dates · {timezone}</p></div><div className="segmented compact"><button aria-pressed={granularity==='day'} onClick={()=>setGranularity('day')}>Daily</button><button aria-pressed={granularity==='week'} onClick={()=>setGranularity('week')}>Weekly</button></div></div>
    {!buckets.length ? <p className="muted">Choose a valid interval of up to one year.</p> : granularity === 'day' ? <div className="calendar-scroll"><div className="workout-calendar">
      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><span className="weekday" key={day}>{day}</span>)}
      {buckets.map((b,index)=><Fragment key={b.date}>
        {(index === 0 || b.date.slice(0,7) !== buckets[index-1].date.slice(0,7)) && <>
          <h3 className="calendar-month">{monthLabel(b.date)}</h3>
          {Array.from({length:(new Date(b.date+'T12:00:00Z').getUTCDay()+6)%7},(_,i)=><span aria-hidden="true" key={`padding-${i}`}/>)}
        </>}
        <button key={b.date} className={`calendar-day ${b.workoutCount ? 'has-workout' : incomplete ? 'coverage-unknown' : ''}`} onClick={()=>select(b.start,b.end)} title={`${b.date}: ${b.workoutCount} recorded workouts${incomplete && !b.workoutCount ? '; coverage incomplete' : ''}`} aria-label={`${b.date}: ${b.workoutCount} recorded workouts`}>
        <small>{b.date.slice(8)}</small><strong>{b.workoutCount || '·'}</strong>
      </button></Fragment>)}
    </div></div> : <div className="frequency-chart" role="group" aria-label="Weekly workout frequency">{buckets.map(b=><button className="frequency-column frequency-button" key={b.date} onClick={()=>select(b.start,b.end)} aria-label={`Week of ${b.date}: ${b.workoutCount} recorded workouts${b.partialPeriod ? ', partial week' : ''}`}><span>{b.workoutCount}</span><div className="bar-track"><div className="bar" style={{height:`${b.workoutCount/max*100}%`}}/></div><small>{b.date.slice(5)}{b.partialPeriod ? '*' : ''}</small></button>)}</div>}
    <p className="muted small">Click a date to inspect its sessions. {incomplete ? 'Empty dates mean no imported records; coverage is incomplete.' : 'Counts describe imported records.'} Weekly buckets start Monday; * marks a partial week.</p>
    <details className="date-breakdown"><summary>Show date breakdown</summary><div className="table-scroll"><table><thead><tr><th>Date{granularity==='week'?' (week starts)':''}</th><th>Workouts</th><th>Elapsed time</th><th>Eligible volume</th></tr></thead><tbody>{buckets.map(b=><tr key={b.date}><td><button className="text-button" onClick={()=>select(b.start,b.end)}>{b.date}</button></td><td>{b.workoutCount}</td><td>{formatDuration(b.durationSeconds)}</td><td>{formatVolume(b.volumeKgReps)}</td></tr>)}</tbody></table></div></details>
  </section>
}
export function WorkoutTrend({ workouts, timezone, options, select }: { workouts: Workout[]; timezone: string; options: MetricOptions; select: (id: string) => void }) {
  const [metric, setMetric] = useState<'volume'|'duration'>('volume')
  const series = [...workouts].sort((a,b)=>Date.parse(a.started_at)-Date.parse(b.started_at)).map(w=>({workout:w,volume:workoutVolume(w,options),duration:workoutDurationSeconds(w)}))
  const max = Math.max(1,...series.map(s=>(metric==='volume'?s.volume.kgReps:s.duration)??0))
  return <section className="panel trend-panel"><div className="panel-heading"><div><h2>Workouts over time</h2><p>One bar per recorded session</p></div><label className="trend-select">Metric<select aria-label="Workout trend metric" value={metric} onChange={e=>setMetric(e.target.value as 'volume'|'duration')}><option value="volume">Volume · kg × reps</option><option value="duration">Duration · minutes</option></select></label></div>
    {!series.length ? <p className="muted">No recorded sessions in this interval.</p> : <div className="session-chart" role="group" aria-label={metric==='volume'?'Workout volume by session':'Workout duration by session'}>{series.map(s=>{
      const value=metric==='volume'?s.volume.kgReps:s.duration
      const label=metric==='volume'?formatVolume(value):formatDuration(value)
      const day=localDay(s.workout.started_at,timezone)
      return <button key={s.workout.id} className={`session-column ${value===null?'unavailable':''}`} onClick={()=>select(s.workout.id)} aria-label={`${day} ${s.workout.name}: ${label}${metric==='volume'?`; ${s.volume.excludedSets} excluded sets`:''}`} title={`${day} · ${s.workout.name} · ${label}`}><span>{value===null?'—':metric==='volume'?amount.format(value):amount.format(value/60)}</span><div className="bar-track"><div className="bar" style={{height:value===null?'0%':`${value/max*100}%`}}/></div><small>{day.slice(5)}</small></button>
    })}</div>}
    <p className="muted small">{metric==='volume'?'Eligible recorded load × reps. Exercise mixes differ; inspect the exercise breakdown before comparing totals.':'Elapsed session time includes rests. Missing end time is not zero duration.'} Click a bar for its source records.</p>
  </section>
}
export function VolumeBreakdown({ volume }: { volume: Volume }) {
  const reasons: [keyof Volume['excluded'],string][] = [['warmup','warmup'],['unknownSetType','unknown set type'],['unsupportedLoad','bodyweight / assisted / unsupported load'],['missingReps','missing reps'],['missingLoad','missing load'],['invalidValue','invalid values']]
  return <div className="volume-breakdown"><div className="table-scroll"><table><thead><tr><th>Exercise</th><th>Eligible volume</th><th>Sets used</th><th>Excluded</th></tr></thead><tbody>{volume.byExercise.map(e=><tr key={e.id}><td>{e.name}</td><td>{formatVolume(e.kgReps)}</td><td>{e.eligibleSets}</td><td>{e.excludedSets}</td></tr>)}</tbody></table></div><p className="muted small">Excluded: {reasons.filter(([key])=>volume.excluded[key]>0).map(([key,label])=>`${volume.excluded[key]} ${label}`).join('; ') || 'none'}. “—” means no eligible recorded sets, not zero volume.</p></div>
}
