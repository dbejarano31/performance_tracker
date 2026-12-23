import { Fragment, useEffect, useRef } from 'react'
import type { Workout } from '../../../packages/contracts/browser'
import { dateBuckets, trainingSummary, type MetricOptions } from '../../../packages/metrics/training'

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
function WorkoutHeatMap({ buckets, incomplete }: { buckets: ReturnType<typeof dateBuckets>; incomplete: boolean }) {
  const offset = (new Date(buckets[0].date + 'T12:00:00Z').getUTCDay() + 6) % 7
  const cells = [...Array<undefined>(offset).fill(undefined), ...buckets]
  const weeks = Math.ceil(cells.length / 7)
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => { if (scroll.current) scroll.current.scrollLeft = scroll.current.scrollWidth }, [weeks])
  const months = cells.flatMap((bucket, index) => {
    if (!bucket || (index !== offset && bucket.date.slice(0, 7) === cells[index - 1]?.date.slice(0, 7))) return []
    return [{ week: Math.floor(index / 7) + 1, date: bucket.date }]
  }).filter((month, index, list) => index === list.length - 1 || list[index + 1].week - month.week >= 2)
  return <>
    <div className="workout-heatmap-scroll" ref={scroll}>
      <div className="workout-heatmap" role="group" aria-label="Workout activity heat map" style={{ '--weeks': weeks } as React.CSSProperties}>
        <div className="heatmap-weekdays"><span>Mon</span><span>Wed</span><span>Fri</span></div>
        <div className="heatmap-months">{months.map(month => <span key={month.date} style={{ gridColumn: month.week }}>{new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(month.date + 'T12:00:00Z'))}</span>)}</div>
        <div className="heatmap-cells">{cells.map((bucket, index) => bucket ? <span role="img"
          key={bucket.date}
          className={`heatmap-cell level-${Math.min(3, bucket.workoutCount)}${!bucket.workoutCount && incomplete ? ' coverage-unknown' : ''}`}
          aria-label={`${bucket.date}: ${bucket.workoutCount} recorded workouts${incomplete && !bucket.workoutCount ? '; coverage incomplete' : ''}`}
          title={`${bucket.date} · ${bucket.workoutCount} recorded workouts`}
        /> : <span key={`padding-${index}`} aria-hidden="true"/>)}</div>
      </div>
    </div>
    <div className="heatmap-legend"><span>Workouts</span>{[0, 1, 2, 3].map(count => <span key={count}><i className={`heatmap-cell level-${count}${count === 0 && incomplete ? ' coverage-unknown' : ''}`} aria-hidden="true"/>{count === 0 ? 'None' : count === 3 ? '3+' : count}</span>)}</div>
  </>
}
export function FrequencyByDate({ workouts, timezone, start, end, incomplete, options }: { workouts: Workout[]; timezone: string; start: string; end: string; incomplete: boolean; options: MetricOptions }) {
  const buckets = dateBuckets(workouts, start, end, timezone, 'day', options)
  const heatMap = buckets.length >= 90
  const monthLabel = (day: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'))
  return <section className="panel frequency-panel">
    <div className="panel-heading"><div><h2>Recorded workouts</h2></div></div>
    {!buckets.length ? <p className="muted">Choose a valid interval of up to one year.</p> : heatMap ? <WorkoutHeatMap buckets={buckets} incomplete={incomplete}/> : <div className="calendar-scroll"><div className="workout-calendar">
      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><span className="weekday" key={day}>{day}</span>)}
      {buckets.map((bucket,index)=><Fragment key={bucket.date}>
        {(index === 0 || bucket.date.slice(0,7) !== buckets[index-1].date.slice(0,7)) && <>
          <h3 className="calendar-month">{monthLabel(bucket.date)}</h3>
          {Array.from({length:(new Date(bucket.date+'T12:00:00Z').getUTCDay()+6)%7},(_,i)=><span aria-hidden="true" key={`padding-${i}`}/>)}
        </>}
        <span role="img" className={`calendar-day ${bucket.workoutCount ? 'has-workout' : incomplete ? 'coverage-unknown' : ''}`} title={`${bucket.date}: ${bucket.workoutCount} recorded workouts${incomplete && !bucket.workoutCount ? '; coverage incomplete' : ''}`} aria-label={`${bucket.date}: ${bucket.workoutCount} recorded workouts`}>
          <small>{bucket.date.slice(8)}</small><strong>{bucket.workoutCount || '·'}</strong>
        </span>
      </Fragment>)}
    </div></div>}

  </section>
}
