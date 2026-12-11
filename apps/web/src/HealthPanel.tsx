import { useEffect, useState } from 'react'
import type { HealthDay, HealthDayLoader, HealthSnapshot } from '../../../packages/contracts/health-browser'
import { healthMetrics, type HealthMetric } from '../../../packages/contracts/apple-health'
import { healthDailySummary, healthLabels } from '../../../packages/metrics/health'
import { localDay, shiftDay } from '../../../packages/metrics/training'
import { formatDuration } from './TrainingMetrics'

export function HealthPanel({ health, timezone, loadDay }: { health?: HealthSnapshot; timezone: string; loadDay?: HealthDayLoader }) {
  const today=localDay(new Date().toISOString(),timezone)
  const [day,setDay]=useState(shiftDay(today,-1))
  const [sources,setSources]=useState<Partial<Record<HealthMetric,string>>>({})
  const [visible,setVisible]=useState<HealthMetric[]>([...healthMetrics])
  const [loaded,setLoaded]=useState<{day:string;data:HealthDay}|null>(null)
  const [failure,setFailure]=useState(false)
  useEffect(()=>{
    if(!loadDay)return
    const controller=new AbortController();setFailure(false)
    void loadDay(day,timezone,controller.signal).then(data=>{if(!controller.signal.aborted)setLoaded({day,data})}).catch(()=>{if(!controller.signal.aborted){setLoaded(null);setFailure(true)}})
    return ()=>controller.abort()
  },[day,timezone,loadDay,health])
  const daily=loadDay ? loaded?.day===day?loaded.data:undefined : health
  const samples=daily?.samples ?? []
  return <section className="panel health-availability" aria-label="Apple Health readings">
    <div className="panel-heading"><div><span className="eyebrow">APPLE HEALTH · RECORDED DATA</span><h2>Your daily health picture</h2><p>One source per metric · {timezone}</p></div><label className="health-date">Date<input aria-label="Health date" type="date" max={today} value={day} onChange={e=>{if(e.target.value)setDay(e.target.value)}}/></label></div>
    {!health?.connections.length && <div className="notice">Connect the iPhone companion, request Health access and choose Sync now. Readings will appear here after the server acknowledges them.</div>}
    {failure && <div role="alert" className="notice warning">Readings could not be loaded. Check your connection or sign in again. Previous readings have been cleared.</div>}
    {loadDay && !daily && !failure && <p role="status" className="muted">Loading this date’s readings…</p>}
    {!!health?.connections.length && <p className="muted small">Coverage is still being verified. Available readings can be shown during a partial import. Choose a source for each metric with multiple writers.</p>}
    <div className="health-visible" aria-label="Visible health metrics">{healthMetrics.map(metric=><label key={metric}><input type="checkbox" checked={visible.includes(metric)} onChange={()=>setVisible(visible.includes(metric)?visible.filter(m=>m!==metric):[...visible,metric])}/>{healthLabels[metric]}</label>)}</div>
    <div className="health-cards">{visible.map(metric=>{
      const available=[...new Map([...(health?.samples ?? []),...samples].filter(s=>s.metric===metric).map(s=>[s.source_bundle_id,s.source_name])).entries()]
      const source=sources[metric] ?? (available.length===1?available[0][0]:'')
      const summary=healthDailySummary(samples,metric,source,day,timezone,daily?.truncated.includes(metric))
      const latest=[...(health?.samples ?? []),...samples].filter(s=>s.metric===metric&&(!source||s.source_bundle_id===source)).map(s=>localDay(metric==='sleep'?s.ended_at:s.started_at,timezone)).sort().at(-1)
      const stream=health?.streams.find(s=>s.metric===metric)
      const records=samples.filter(s=>summary.recordIds.includes(s.id)).sort((a,b)=>b.started_at.localeCompare(a.started_at))
      const stale=!stream?.last_acknowledged_at||Date.now()-Date.parse(stream.last_acknowledged_at)>30*60000
      const value=summary.value===null?'—':metric==='sleep'?formatDuration(summary.value):new Intl.NumberFormat('en-GB',{maximumFractionDigits:metric==='steps'?0:1}).format(summary.value)
      return <article className={`health-card health-${metric}`} key={metric}>
        <div className="stat-title"><span>{healthLabels[metric]}</span><span className="stat-icon" aria-hidden="true">{metric==='sleep'?'☾':metric==='resting_heart_rate'?'♡':metric==='steps'?'↗':'⌁'}</span></div>
        <label className="health-source">Source<select aria-label={`${healthLabels[metric]} source`} value={source} onChange={e=>setSources({...sources,[metric]:e.target.value})}><option value="">{available.length > 1 ? `Choose one of ${available.length} sources` : 'Choose a source'}</option>{available.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
        <strong className="health-value">{value}{summary.value!==null&&metric!=='sleep'&&<small> {summary.unit==='count'?'steps':summary.unit}</small>}</strong>
        <p className="muted small">{summary.reason ?? (metric==='resting_heart_rate'?'Latest source-recorded observation':metric==='sleep'?'Asleep intervals · local wake date':'Recorded interval total · selected source')}</p>
        {latest && <p className="muted small">Latest imported date: {latest}{latest!==day && <button className="text-button accent" onClick={()=>setDay(latest)}>Show latest {healthLabels[metric].toLowerCase()} date</button>}</p>}
        <p className="health-quality">{!stream?.last_acknowledged_at?'Not synced yet':stream.is_partial?'Sync acknowledged · coverage unverified':'Imported coverage'}{day===today?' · Today in progress':''}{stale?' · Stale or not synced':''}</p>
        <p className="muted small">Last acknowledged: {stream?.last_acknowledged_at ? new Date(stream.last_acknowledged_at).toLocaleString('en-GB',{timeZone:timezone}):'Not synced'}</p>
        {!!records.length&&<details><summary>Inspect {records.length} contributing records</summary><div className="health-evidence">{records.slice(0,100).map(s=><div key={s.id}><span>{new Date(s.started_at).toLocaleString('en-GB',{timeZone:timezone})}</span><strong>{s.category?.replaceAll('_',' ') ?? `${s.value} ${s.unit}`}</strong><small>{s.source_name} · {s.source_version}</small><small>App reference: {s.id}</small></div>)}{records.length>100&&<p>Showing 100 of {records.length} contributing records.</p>}</div></details>}
      </article>
    })}</div>
    <p className="muted small">Missing dates are unknown, never zero-filled. Steps and energy are unavailable when source intervals overlap or cross midnight. Sleep unions supported asleep intervals and removes awake overlap. Totals describe imported records and may differ from Apple Health’s merged view.</p>
  </section>
}
