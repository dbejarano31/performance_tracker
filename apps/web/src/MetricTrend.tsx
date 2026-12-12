import { useEffect, useRef } from 'react'

/** Full-period chart with an always-visible value strip. Nulls remain gaps. */
export function MetricTrend({ points, label, format }: { points: { day: string; value: number | null }[]; label: string; format: (value: number | null) => string }) {
  const values = useRef<HTMLDivElement>(null)
  const lastDay = points.at(-1)?.day
  useEffect(() => { if (values.current) values.current.scrollLeft = values.current.scrollWidth }, [points.length, lastDay])
  const max = Math.max(1, ...points.flatMap(p => p.value === null ? [] : [p.value]))
  const width = 300, height = 72, step = width / Math.max(1, points.length)
  return <div className="metric-trend" role="group" aria-label={label}>
    <svg className="trend-overview" viewBox={`0 0 ${width} ${height + 4}`} preserveAspectRatio="none" aria-hidden="true">
      {[0, 0.5, 1].map(tick => <line key={tick} x1="0" x2={width} y1={height * tick} y2={height * tick} className="trend-grid"/>)}
      {points.map((p, index) => p.value === null ? <circle key={p.day} cx={(index + .5) * step} cy={height + 2} r="1" className="trend-gap"/> : <rect key={p.day} x={index * step + step * .15} y={height - p.value / max * height} width={step * .7} height={Math.max(1, p.value / max * height)} rx="1"/>)}
    </svg>
    <div className="trend-values" ref={values}><div className="metric-trend-bars">{points.map(p => <div className={`metric-trend-day ${p.value === null ? 'missing' : ''}`} key={p.day}>
      <span className="trend-number">{format(p.value)}</span><time dateTime={p.day}>{p.day.slice(8)}/{p.day.slice(5, 7)}</time>
    </div>)}</div></div>
    {!points.length && <p className="muted">Choose a valid interval of up to one year.</p>}
  </div>
}
