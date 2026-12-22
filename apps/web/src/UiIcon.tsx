/** One local line-icon vocabulary; no external assets or icon runtime. */
export function UiIcon({ name }: { name: 'overview' | 'workouts' | 'health' | 'settings' | 'refresh' | 'arrow' | 'sets' }) {
  const paths = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="11" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="18" width="7" height="3" rx="1"/></>,
    workouts: <><path d="M7 4h10M7 20h10M4 8v8M20 8v8M8 6v12M16 6v12M8 12h8"/></>,
    health: <><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/><path d="M4 12h4l2-4 4 8 2-4h4"/></>,
    settings: <><path d="m9 3-.8 2.5L6 6 3.5 5.5 2 8l1.7 2v3L2 15l1.5 2.5L6 17l2.2.5L9 20h3l.8-2.5L15 17l2.5.5L19 15l-1.7-2v-3L19 8l-1.5-2.5L15 6l-2.2-.5L12 3Z"/><circle cx="10.5" cy="11.5" r="3"/></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 6a8 8 0 0 1 13 2l1 4M4 12l1 4a8 8 0 0 0 13 2"/></>,
    arrow: <><path d="M5 12h14m-5-5 5 5-5 5"/></>,
    sets: <><path d="M9 5h11M9 12h11M9 19h11"/><circle cx="4" cy="5" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="19" r="1"/></>,
  }
  return <svg className="ui-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}
