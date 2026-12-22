import { useEffect, useRef, useState } from 'react'
import type { HealthDayLoader } from '../../../packages/contracts/health-browser'
import type { BrowserSnapshot, Workout } from '../../../packages/contracts/browser'
import { localDay, shiftDay, workoutVolume, workoutDurationSeconds, type MetricOptions } from '../../../packages/metrics/training'
import { VolumeBreakdown, formatDuration, formatVolume } from './TrainingMetrics'
import { AccessDenied, SessionExpired, type Backend, type FixtureState } from './lib/backend'

import { ouraIntegration } from '../../../packages/contracts/oura'
import { HealthPanel, HealthSourceSettings, type HealthSources } from './HealthPanel'
import { Cockpit, ThemeControl } from './Cockpit'
import { AthleteOverview } from './AthleteOverview'
import { UiIcon } from './UiIcon'

type View = 'overview' | 'workouts' | 'health' | 'settings'
const views: { id: View; label: string; path: string; icon: string }[] = [
  { id: 'overview', label: 'Overview', path: '/', icon: '◫' },
  { id: 'workouts', label: 'Workout history', path: '/workouts', icon: '≡' },
  { id: 'health', label: 'Health', path: '/health', icon: '♡' },
  { id: 'settings', label: 'Connections & settings', path: '/settings', icon: '◎' },
]
const route = (): View => views.find(v => v.path === location.pathname)?.id ?? 'overview'
const shownDate = (instant: string | null, timezone: string) => instant ? new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(instant)) : 'Not available'

export function App({ backend, redesignPreview = false }: { backend: Backend; redesignPreview?: boolean }) {
  const [mobile, setMobile] = useState(() => window.matchMedia?.('(max-width: 767px)').matches ?? false)
  const [sidebarOpen, setSidebarOpen] = useState(() => !(window.matchMedia?.('(max-width: 767px)').matches ?? false))
  const sidebarToggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 767px)')
    if (!media) return
    const resize = () => { setMobile(media.matches); setSidebarOpen(!media.matches) }
    media.addEventListener('change', resize)
    return () => media.removeEventListener('change', resize)
  }, [])
  useEffect(() => {
    if (!mobile || !sidebarOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setSidebarOpen(false); sidebarToggle.current?.focus() }
      if (event.key !== 'Tab') return
      const controls = Array.from(document.querySelectorAll<HTMLElement>('.sidebar button, .sidebar a, .sidebar select')).filter(el => el.getClientRects().length > 0)
      const first = controls[0], last = controls[controls.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', keydown)
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', keydown) }
  }, [mobile, sidebarOpen])
  const [snapshot, setSnapshot] = useState<BrowserSnapshot | null>(null)
  const [status, setStatus] = useState<'loading' | 'signed-out' | 'ready' | 'denied' | 'error'>('loading')
  const [message, setMessage] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [view, setView] = useState<View>(route)
  const [revision, setRevision] = useState(0)
  const [previewOwner, setPreviewOwner] = useState<'one' | 'two'>('one')
  const [previewState, setPreviewState] = useState<FixtureState>('ready')
  const [connecting, setConnecting] = useState(false)
  const connectionRequest = useRef<AbortController | null>(null)
  const initialized = useRef(false)
  const request = useRef<AbortController | null>(null)
  const cleared = useRef(false)
  const refreshInPlace = useRef(false)
  const clear = () => { setRefreshing(false); refreshInPlace.current = false; request.current?.abort(); connectionRequest.current?.abort(); setSnapshot(null) }
  useEffect(() => {
    let mounted = true
    const result = new URLSearchParams(location.search).get('hevy')
    if (result) {
      setMessage(result === 'connected' ? 'Hevy is connected. Choose Import next batch in Connections & settings to begin the initial 90-day scan.' : result === 'blocked' ? 'Hevy testing is not enabled yet.' : 'Hevy sign-in did not complete. Try connecting again.')
      history.replaceState(null, '', location.pathname)
    }
    const changed = () => { if (mounted && initialized.current) { refreshInPlace.current = false; clear(); setRevision(n => n + 1) } }
    const unsubscribe = backend.subscribe(changed)
    void backend.initialize().then(() => {
      if (mounted) { initialized.current = true; setRevision(n => n + 1) }
    }).catch(() => {
      if (mounted) { setMessage('Sign-in did not complete. Please try again.'); setStatus('signed-out') }
    })
    const connectivity = () => { clear(); setOnline(navigator.onLine); setRevision(n => n + 1) }
    const pop = () => setView(route())
    window.addEventListener('online', connectivity); window.addEventListener('offline', connectivity)
    window.addEventListener('popstate', pop)
    const recheck = () => { if (mounted && initialized.current && !cleared.current) { refreshInPlace.current = true; setRevision(n => n + 1) } }
    const visible = () => { if (document.visibilityState === 'visible') recheck() }
    document.addEventListener('visibilitychange', visible)
    const timer = setInterval(recheck, 60000)
    return () => { mounted = false; unsubscribe(); clearInterval(timer); request.current?.abort(); connectionRequest.current?.abort(); window.removeEventListener('online', connectivity); window.removeEventListener('offline', connectivity); window.removeEventListener('popstate', pop); document.removeEventListener('visibilitychange', visible) }
  }, [backend])
  useEffect(() => {
    if (!initialized.current || !online || cleared.current) return
    const controller = new AbortController(); request.current?.abort(); request.current = controller
    const background = refreshInPlace.current; refreshInPlace.current = false
    if (background) setRefreshing(true)
    if (!background) { setStatus('loading'); setSnapshot(null) }
    void backend.load(controller.signal).then(result => {
      if (controller.signal.aborted) return
      setRefreshing(false); setSnapshot(result); setStatus(result ? 'ready' : 'signed-out')
    }).catch(error => {
      if (controller.signal.aborted) return
      setRefreshing(false); setSnapshot(null)
      if (error instanceof SessionExpired) { setStatus('signed-out'); setMessage('Your session has ended. Sign in again to continue.') }
      else setStatus(error instanceof AccessDenied ? 'denied' : 'error')
    })
    return () => controller.abort()
  }, [backend, revision, online])
  const navigate = (next: View) => { if (mobile) { setSidebarOpen(false); sidebarToggle.current?.focus() } setView(next); history.pushState(null, '', views.find(v => v.id === next)!.path) }
  const signOut = async () => {
    cleared.current = true; clear(); setStatus('signed-out'); setMessage('')
    try { await backend.signOut(); navigate('overview') }
    catch { setMessage('This screen has been cleared. Sign-out could not complete; please retry.'); }
  }
  const importHevy = async () => {
    if(!backend.importHevy) return
    const controller=new AbortController(); connectionRequest.current?.abort(); connectionRequest.current=controller
    setConnecting(true);setMessage('')
    try {const result=await backend.importHevy(controller.signal);if(!controller.signal.aborted)setMessage(result)}
    catch(error){if(!controller.signal.aborted)setMessage(error instanceof Error?error.message:'Import unavailable.')}
    finally{setConnecting(false)}
  }
  const connectHevy = async () => {
    if (!backend.connectHevy) return
    const controller = new AbortController(); connectionRequest.current?.abort(); connectionRequest.current = controller
    setConnecting(true); setMessage('')
    try { await backend.connectHevy(controller.signal) }
    catch (error) { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Hevy connection is unavailable.') }
    finally { setConnecting(false) }
  }
  const preview = (owner = previewOwner, state = previewState) => { setPreviewOwner(owner); setPreviewState(state); cleared.current = false; backend.preview?.(owner, state) }
  const login = async (provider: 'google' | 'azure') => { cleared.current = false; setMessage(''); try { await backend.signIn(provider) } catch { setMessage('Sign-in is unavailable. Please try again.') } }
  return <div className={`app-layout${redesignPreview ? ' athlete-app' : ''}${sidebarOpen ? '' : ' sidebar-closed'}`}>
    {redesignPreview && <a className="skip-link" href="#main-content">Skip to content</a>}
    {mobile && sidebarOpen && <button className="sidebar-backdrop" aria-label="Close navigation" tabIndex={-1} onClick={() => { setSidebarOpen(false); sidebarToggle.current?.focus() }}/> }
    <aside className="sidebar" aria-label="Workspace sidebar">
      <button ref={sidebarToggle} className="sidebar-toggle" aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'} aria-expanded={sidebarOpen} aria-controls="workspace-sidebar" onClick={() => setSidebarOpen(open => !open)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg></button>
      <div id="workspace-sidebar" className="sidebar-content" hidden={!sidebarOpen}>
      <a className="brand" href="/" aria-label="Performance Tracker home" onClick={e => { e.preventDefault(); navigate('overview') }}><span className="brand-mark">{redesignPreview ? 'PT' : <>p<span>t</span></>}</span><span className="brand-name">Performance<br/><strong>Tracker</strong></span></a>
      <div className="nav-label">YOUR WORKSPACE</div>
      <nav aria-label="Main navigation">{views.filter(v => !redesignPreview || v.id !== 'health' || !!snapshot?.health?.connections.length).map(v => <a key={v.id} href={v.path} title={v.label} aria-label={v.label} aria-current={view === v.id ? 'page' : undefined} onClick={e => { e.preventDefault(); navigate(v.id) }}>{redesignPreview ? <UiIcon name={v.id}/> : <span aria-hidden="true">{v.icon}</span>}{redesignPreview ? <span className="nav-text">{v.id === 'settings' ? 'Settings' : v.id === 'workouts' ? 'Workouts' : v.label}</span> : v.label}</a>)}</nav>
      {!redesignPreview && <><div className="sidebar-connections"><div className="nav-label">DATA SOURCES</div><div><span>Hevy</span><span className={snapshot?.connections.some(c => c.provider === 'hevy' && c.connection_status === 'connected') ? 'source-indicator connected' : 'source-indicator'}/></div><div><span>Apple Health</span><small>{snapshot?.health?.connections.length ? 'Paired' : 'Not paired'}</small></div><div><span>Oura</span><small>Not connected</small></div></div><div className="sidebar-bottom"><ThemeControl/><span className="live-dot"/> Private by design<p>Your records. Your perspective.</p></div></>}
      </div>
    </aside>
    <div className="workspace" inert={mobile && sidebarOpen}>
      <header className="topbar"><div className="workspace-heading"><span className="breadcrumb">{redesignPreview ? 'Performance Tracker' : <>Workspace <span>/</span> {views.find(v => v.id === view)?.label}</>}</span></div><div className="identity"><span className="pill">{backend.mode === 'fixtures' ? 'Synthetic preview' : 'Private workspace'}</span>{snapshot && <div className="account-display" aria-label="Signed-in account"><span className="avatar" aria-hidden="true">{(snapshot.profile.display_name?.trim() || 'U')[0].toUpperCase()}</span><span>{snapshot.profile.display_name?.trim() || 'Your account'}</span></div>}<button className="text-button" disabled={!snapshot || refreshing} onClick={() => { setRefreshing(true); refreshInPlace.current = true; setRevision(n => n + 1) }}>{redesignPreview ? <UiIcon name="refresh"/> : '↻'} {refreshing ? 'Refreshing…' : 'Refresh'}</button><button className="text-button" onClick={() => void signOut()}>Sign out</button></div></header>
      {backend.mode === 'fixtures' && <div className="preview-bar"><span><strong>Demo workspace</strong> · Invented records only</span><details className="demo-tools"><summary>Demo tools</summary><div><label>Test identity <select aria-label="Preview identity" value={previewOwner} onChange={e => preview(e.target.value as 'one' | 'two')}><option value="one">Alex</option><option value="two">Sam</option></select></label><label>State <select aria-label="Preview state" value={previewState} onChange={e => preview(previewOwner, e.target.value as FixtureState)}>{['ready','empty','partial','stale','reconnect','denied','error'].map(s => <option key={s}>{s}</option>)}</select></label></div></details></div>}
      <main id="main-content">
        {!online ? <State title="You’re offline" text="Your training data requires a connection. Detailed records are not stored for offline use."/> : status === 'loading' ? <State title="Opening your workspace…" text="Checking access and loading your records."/> : status === 'signed-out' ? <div className="welcome"><span className="eyebrow">A CLEARER VIEW OF YOUR TRAINING</span><h1>Your training,<br/><em>in perspective.</em></h1><p>A private home for your workout history.<br/>See what you recorded, where it came from,<br/>and how current it is.</p><div className="login-panel"><h2>{backend.mode === 'fixtures' ? 'Explore the workspace' : 'Welcome back'}</h2><p>{backend.mode === 'fixtures' ? 'Try the dashboard with two independent synthetic identities. No account or tracker connection needed.' : 'Sign in with your invited account to continue.'}</p>{backend.mode === 'fixtures' ? <button className="primary" onClick={() => preview()}>Open demo workspace <span aria-hidden="true">↗</span></button> : <><button className="primary" onClick={() => void login('google')}>Continue with Google</button><button className="secondary" onClick={() => void login('azure')}>Continue with Microsoft</button></>}<small>{backend.mode === 'fixtures' ? 'Nothing you see here is real health data.' : 'Access is limited to invited, verified identities.'}</small></div></div> : status === 'denied' ? <State title="Access not granted" text="This account does not have access to the workspace. Sign out and use an invited account."/> : status === 'error' ? <State title="We couldn’t open your workspace" text="Your records have been cleared from this screen. Check your connection and try again."><button className="primary" onClick={() => setRevision(n => n + 1)}>Try again</button></State> : snapshot ? <Dashboard redesignPreview={redesignPreview} loadHealthDay={backend.loadHealthDay} key={snapshot.profile.user_id} snapshot={snapshot} view={view} navigate={navigate} demo={backend.mode === 'fixtures'} connectHevy={backend.connectHevy ? () => void connectHevy() : undefined} connecting={connecting} importHevy={backend.importHevy ? () => void importHevy() : undefined} reload={() => setRevision(n => n + 1)}/> : null}
        {message && <div role="alert" className="notice warning">{message}<button className="text-button" onClick={() => void signOut()}>Sign out</button></div>}
      </main>
      <footer>PERFORMANCE TRACKER <span>Private training context · {backend.mode === 'fixtures' ? 'Synthetic preview' : 'Read-only records'}</span></footer>
    </div>
  </div>
}
function State({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return <section className="state" role="status"><span className="state-symbol" aria-hidden="true">◎</span><h1>{title}</h1><p>{text}</p>{children}</section>
}
function Dashboard({ snapshot, view, navigate, demo, connectHevy, connecting, importHevy, reload, loadHealthDay, redesignPreview }: { redesignPreview: boolean; loadHealthDay?: HealthDayLoader; snapshot: BrowserSnapshot; view: View; navigate: (v: View) => void; demo: boolean; connectHevy?: () => void; connecting: boolean; importHevy?: () => void; reload: () => void }) {
  const timezone = snapshot.profile.timezone
  const today = localDay(new Date().toISOString(), timezone)
  const [healthSources, setHealthSources] = useState<HealthSources>({})
  const [period, setPeriod] = useState('28')
  const [start, setStart] = useState(shiftDay(today, -27))
  const [end, setEnd] = useState(shiftDay(today, 1))
  const [exercise, setExercise] = useState('all')
  const [selected, setSelected] = useState<string | null>(null)
  const [includeWarmups, setIncludeWarmups] = useState(false)
  const metricOptions: MetricOptions = { includeWarmups, exerciseId: exercise === 'all' ? undefined : exercise }
  const connection = snapshot.connections.find(c => c.provider === 'hevy')
  const earliest = connection ? localDay(connection.backfill_start_at, timezone) : undefined
  const invalid = !start || !end || start >= end || (earliest !== undefined && start < earliest)
  const exercises = Array.from(new Map(snapshot.workouts.flatMap(w => w.workout_exercises.map(e => [e.catalog_id, e.name] as const))).entries())
  const filtered = invalid ? [] : snapshot.workouts.filter(w => { const day = localDay(w.started_at, timezone); return day >= start && day < end && (exercise === 'all' || w.workout_exercises.some(e => e.catalog_id === exercise)) }).sort((a,b) => b.started_at.localeCompare(a.started_at))
  const detail = filtered.find(w => w.id === selected)
  const stale = !connection?.last_successful_sync_at || Date.now() - Date.parse(connection.last_successful_sync_at) > 30 * 60000
  const incomplete = !connection?.backfill_complete || connection.is_partial || snapshot.truncated || (!!earliest && start <= earliest)
  const status = !connection ? 'Not connected' : connection.connection_status === 'needs_reconnect' ? 'Reconnect needed' : connection.connection_status !== 'connected' ? 'Not connected' : stale ? 'Stale data' : connection.last_error_code ? 'Degraded' : incomplete ? 'Import in progress' : 'Up to date'
  const choosePeriod = (value: string) => { setPeriod(value); if (value !== 'custom') { setStart(shiftDay(today, 1 - Number(value))); setEnd(shiftDay(today, 1)) } }
  const overviewTitle = !connection || !filtered.length ? 'Training overview'
    : incomplete ? 'Training history is still importing'
    : `${filtered.length} workouts ${period === 'custom' ? 'in this interval' : `in the last ${period} days`}`
  const title = view === 'overview' ? redesignPreview ? overviewTitle : 'Your cockpit'
    : view === 'workouts' ? 'Workout history' : view === 'health' ? 'Your health, recorded.' : 'Connections & settings'
  return <>
    <div className="page-heading"><div>{view !== 'overview' && <span className="eyebrow">{view === 'settings' ? 'YOUR DATA, YOUR CONTROL' : 'YOUR PERFORMANCE, CONNECTED'}</span>}<h1>{title}</h1>{redesignPreview && view === 'overview' && <p className="source-freshness">Hevy · {connection?.last_successful_sync_at ? `Last successful check ${shownDate(connection.last_successful_sync_at, timezone)}` : 'No successful check recorded'}{incomplete && ' · partial coverage'}</p>}{view !== 'overview' && <p>{view === 'workouts' ? 'Explore your source records, one workout at a time.' : view === 'health' ? 'Source-specific readings from your iPhone companion.' : 'See what’s connected and how your data is handled.'}</p>}</div><span className={'status-badge ' + (status === 'Up to date' ? 'good' : 'caution')}><span className="live-dot"/>{view === 'health' ? snapshot.health?.connections.length ? 'Phone paired' : 'Not paired' : status}</span></div>
    {(view === 'overview' || view === 'workouts' || view === 'health') && <>
      <div className="filterbar"><div className="segmented" aria-label="Date range">{['7','28','90','custom'].map(p => <button key={p} aria-pressed={period === p} onClick={() => choosePeriod(p)}>{p === 'custom' ? 'Custom' : `${p} days`}</button>)}</div>{view !== 'health' && <label className="exercise-filter">Exercise<select aria-label="Filter by exercise" value={exercise} onChange={e => setExercise(e.target.value)}><option value="all">All exercises</option>{exercises.map(([id,name]) => <option value={id} key={id}>{name}</option>)}</select></label>}</div>
      {period === 'custom' && <div className="date-inputs"><label>Start date (inclusive)<input type="date" min={earliest} value={start} onChange={e => setStart(e.target.value)}/></label><label>End date (exclusive)<input type="date" min={start} value={end} onChange={e => setEnd(e.target.value)}/></label></div>}
      <details className="filter-details"><summary>Filter details & data notes</summary><div className="interval">{start} → {end} (exclusive) <span>· {timezone}</span></div>
      {view !== 'health' && <label className="volume-toggle"><input type="checkbox" checked={includeWarmups} onChange={e=>setIncludeWarmups(e.target.checked)}/>Include warmups in volume</label>}
      {exercise !== 'all' && <p className="muted small">Volume is for the selected exercise. Time covers whole sessions containing that exercise.</p>}
      {view !== 'health' && <details className="coverage-detail"><summary>{incomplete ? 'Partial coverage' : 'Imported history'}{stale ? ' · Stale' : ''} · Data notes</summary><div className="notice"><span aria-hidden="true">ⓘ</span><span>{incomplete ? 'Coverage is incomplete. Visible records may not represent the full period.' : 'Source coverage is complete for imported history; today is still in progress.'} {stale && 'The last successful check is over 30 minutes old or unavailable.'} {connection?.last_error_code && 'The latest source check failed; retained data is shown.'} </span></div></details>}
      </details>
      {invalid && <div role="alert" className="notice warning">Choose an end date after the start date, within retained coverage.</div>}
    </>}
    {view === 'overview' && redesignPreview && <AthleteOverview workouts={filtered} timezone={timezone} start={start} end={end} options={metricOptions} incomplete={incomplete} connected={connection?.connection_status === 'connected'}
      selectDates={(from,to)=>{setStart(from);setEnd(to);setPeriod('custom');setSelected(null);navigate('workouts')}} openWorkouts={()=>navigate('workouts')}
      recent={<section className="panel"><div className="panel-heading"><div><h2>Recent workouts</h2><p>Latest in this interval</p></div><span className="source-tag">Hevy</span></div><WorkoutList workouts={filtered.slice(0,5)} timezone={timezone} options={metricOptions} choose={id=>{setSelected(id);navigate('workouts')}}/><button className="text-button accent view-all-workouts" onClick={()=>navigate('workouts')}>View all workouts <UiIcon name="arrow"/></button></section>}
    />}
    {view === 'overview' && !redesignPreview && <Cockpit todayWorkouts={snapshot.workouts.filter(w => localDay(w.started_at, timezone) === today && (exercise === 'all' || w.workout_exercises.some(e => e.catalog_id === exercise)))} sources={healthSources} configureSources={() => navigate('settings')} loadHealthDay={loadHealthDay} health={snapshot.health} workouts={filtered} options={metricOptions} incomplete={incomplete} timezone={timezone} start={start} end={end}
      selectDates={(from,to)=>{setStart(from);setEnd(to);setPeriod('custom');setSelected(null);navigate('workouts')}}
      selectWorkout={id=>{setSelected(id);navigate('workouts')}}
      records={<section className="panel"><div className="panel-heading"><div><h2>Exercise records</h2><p>Recorded sets for one exercise</p></div></div><ExerciseRecords workouts={filtered} exercises={exercises} timezone={timezone}/></section>}
      recent={<section className="panel"><div className="panel-heading"><div><h2>Recent sessions</h2><p>The latest records in this interval</p></div><button className="text-button accent" onClick={() => navigate('workouts')}>View history ↗</button></div><WorkoutList workouts={filtered.slice(0,3)} timezone={timezone} options={metricOptions} choose={id => { setSelected(id); navigate('workouts') }}/></section>}
    />}
    {view === 'health' && <HealthPanel sources={healthSources} configure={() => navigate('settings')} start={start} end={end} loadDay={loadHealthDay} health={snapshot.health} timezone={timezone}/>}
    {view === 'workouts' && <section className="panel"><div className="panel-heading"><div><h2>Workout history</h2><p>{filtered.length} visible records · newest first</p></div><span className="source-tag">Hevy</span></div><WorkoutList workouts={filtered} timezone={timezone} options={metricOptions} choose={id => setSelected(selected === id ? null : id)}/>{detail && <WorkoutDetail workout={detail} timezone={timezone} options={metricOptions} close={() => setSelected(null)}/>}</section>}
    {view === 'settings' && <>
      <section className="panel" aria-label="Oura integration"><div className="panel-heading"><div><h2>Oura</h2><p>Sleep and daily activity · setup pending</p></div><span className="source-tag">Not connected</span></div><p className="muted">The connector scaffold is in place. Live authorization and import are not enabled yet.</p><dl className="settings-list"><div><dt>Planned datasets</dt><dd>{ouraIntegration.datasets.join(', ')}</dd></div><div><dt>Access</dt><dd>Read-only · {ouraIntegration.scopes.join(', ')} scope</dd></div><div><dt>Initial history</dt><dd>90 days, then accumulating history</dd></div></dl><p className="muted small">Active and total calories stay separate. Oura sleep records retain their source dates; readings will not be mixed with Apple Health automatically.</p><button className="secondary" disabled>Connect Oura · setup pending</button></section>
      <HealthSourceSettings health={snapshot.health} sources={healthSources} onChange={setHealthSources}/>
      <section className="panel"><div className="panel-heading"><div><h2>Apple Health</h2><p>{snapshot.health?.connections.length ? 'Phone paired · foreground sync' : 'Pair the iPhone companion to begin'}</p></div><button className="secondary" onClick={reload}>Reload records</button></div><p className="muted">Open the companion on your unlocked iPhone, request Health access, then choose Sync now. Keep Tailscale connected on both devices. Imported records appear in Health and your cockpit. Background sync is not enabled.</p><button className="text-button accent" onClick={()=>navigate('health')}>Open health readings ↗</button></section>
      <section className="panel"><div className="panel-heading"><div><h2>Hevy</h2><p>Detailed workout records · read-only</p></div><span className="source-logo">H</span></div><dl className="settings-list"><div><dt>Connection</dt><dd>{status}{demo && ' · simulated'}</dd></div><div><dt>Coverage begins</dt><dd>{connection ? shownDate(connection.backfill_start_at, timezone) : 'No imported history'}</dd></div><div><dt>Initial backfill</dt><dd>{connection?.backfill_complete ? 'Complete' : 'Not complete'} · {connection?.is_partial ? 'Partial coverage' : 'See source status'}</dd></div><div><dt>Last attempt</dt><dd>{shownDate(connection?.last_attempt_at ?? null, timezone)}</dd></div><div><dt>Last successful check</dt><dd>{shownDate(connection?.last_successful_sync_at ?? null, timezone)}</dd></div><div><dt>Last reconciliation</dt><dd>{shownDate(connection?.last_successful_reconciliation_at ?? null, timezone)}</dd></div></dl><div className="notice">{demo ? 'These timestamps are invented examples. Live connection is unavailable in the synthetic preview.' : !connectHevy ? 'Use the Mac’s local dashboard to connect or import Hevy. Retained workouts are readable here.' : 'Authorize read-only workout and exercise access through Hevy. Import runs in bounded batches. Automatic sync and edit/delete reconciliation are not enabled in this local test.'}</div>{!demo && <div className="import-actions"><button className="primary" disabled={!importHevy || connecting || connection?.connection_status!=='connected' || connection?.backfill_scan_complete} onClick={importHevy}>Import next batch</button><button className="secondary" disabled={connecting} onClick={reload}>Reload records</button><p className="muted small">{connection?.backfill_scan_complete ? 'Initial scan finished; reconciliation remains unverified.' : `Next provider page: ${connection?.backfill_next_page ?? 1}. Imported history stays marked partial.`}</p></div>}<button className="secondary" disabled={!connectHevy || connecting} onClick={connectHevy}>{connectHevy ? connecting ? 'Opening Hevy…' : connection?.connection_status === 'connected' ? 'Reauthorize Hevy' : 'Connect Hevy' : demo ? 'Connect Hevy · not available yet' : 'Manage Hevy on your Mac'}</button></section>
      <div className="content-grid"><section className="panel"><h2>Application preferences</h2><p className="muted">Current profile settings. Editing arrives in a later slice.</p><dl className="settings-list"><div><dt>Display name</dt><dd>{snapshot.profile.display_name || 'Not set'}</dd></div><div><dt>Timezone</dt><dd>{timezone}</dd></div><div><dt>Display units</dt><dd>{snapshot.profile.preferred_unit_system}</dd></div></dl></section><section className="panel"><h2>Agent access</h2><p className="muted">Your Hermes instance will receive its own revocable, read-only app credential.</p><div className="notice">Credential creation and connection instructions are not available yet. No agent currently has access through this app.</div><button className="secondary" disabled>Create credential · not available yet</button></section></div>
      <section className="panel"><h2>Data lifecycle</h2><p className="muted">Disconnect will remove imported provider data and credentials. Account deletion will revoke app access and remove app-controlled copies. Information already retrieved into independently managed Hermes or chat systems remains outside this app’s deletion control.</p><p className="muted">These operations are not available in this preview. Daily backups and deletion completion must be validated before the hosted pilot.</p></section>
    </>}
  </>
}
function WorkoutList({ workouts, timezone, choose, options = {} }: { workouts: Workout[]; timezone: string; choose: (id: string) => void; options?: MetricOptions }) {
  if (!workouts.length) return <div className="empty"><span aria-hidden="true">↗</span><h3>No workouts in this interval</h3><p>Try a different date range or check your connection coverage.</p></div>
  return <div className="workout-list">{workouts.map(w => <button key={w.id} className="workout-row" onClick={() => choose(w.id)}><span className="workout-icon" aria-hidden="true">↗</span><span className="workout-name"><strong>{w.name}</strong><small>{shownDate(w.started_at, timezone)} · {w.workout_exercises.length} recorded exercises</small></span><span className="row-metrics"><strong>{formatDuration(workoutDurationSeconds(w))}</strong><small>{formatVolume(workoutVolume(w, options).kgReps)}</small></span><span className="source-tag">Hevy</span><span aria-hidden="true">→</span></button>)}</div>
}
function WorkoutDetail({ workout, timezone, close, options }: { workout: Workout; timezone: string; close: () => void; options: MetricOptions }) {
  return <section className="workout-detail" aria-label="Workout details"><div className="panel-heading"><h2>{workout.name}</h2><button className="text-button" onClick={close}>Close details</button></div><p>{shownDate(workout.started_at, timezone)} → {shownDate(workout.ended_at ?? null, timezone)} · {timezone} · Hevy</p><div className="session-metrics"><div><span>Elapsed workout time</span><strong>{formatDuration(workoutDurationSeconds(workout))}</strong></div><div><span>Eligible external-load volume{options.exerciseId ? " · selected exercise" : ""}</span><strong>{formatVolume(workoutVolume(workout, options).kgReps)}</strong></div></div><VolumeBreakdown volume={workoutVolume(workout, options)}/><p className="record-ref">App reference: {workout.id}</p>{workout.notes && <p>{workout.notes}</p>}{[...workout.workout_exercises].sort((a,b) => a.source_position-b.source_position).map(e => <div key={e.id}><h3>{e.name}</h3><SetsTable sets={e.workout_sets}/></div>)}</section>
}
function SetsTable({ sets }: { sets: Workout['workout_exercises'][number]['workout_sets'] }) {
  return <div className="table-scroll"><table><thead><tr><th>Set</th><th>Type</th><th>Reps</th><th>Recorded load</th></tr></thead><tbody>{[...sets].sort((a,b) => a.source_position-b.source_position).map(s => <tr key={s.source_position}><td>{s.source_position+1}</td><td>{s.source_type}</td><td>{s.repetitions ?? 'Not recorded'}</td><td>{(s.source_load_kg ?? s.external_load_kg) === null ? 'Not recorded' : `${s.source_load_kg ?? s.external_load_kg} kg`}<small>{s.load_semantics}</small></td></tr>)}</tbody></table></div>
}
function ExerciseRecords({ workouts, exercises, timezone }: { workouts: Workout[]; exercises: [string,string][]; timezone: string }) {
  const [selected, setSelected] = useState('')
  const id = exercises.some(([key]) => key === selected) ? selected : exercises[0]?.[0]
  const recent = workouts.flatMap(w => w.workout_exercises.filter(e => e.catalog_id === id).map(e => ({ ...e, started_at: w.started_at })))
  return <><label className="full-select">Exercise<select aria-label="Inspect exercise" value={id ?? ''} onChange={e => setSelected(e.target.value)}>{exercises.length ? exercises.map(([key,name]) => <option key={key} value={key}>{name}</option>) : <option value="">No exercises</option>}</select></label>{recent[0] ? <><div className="record-date">Latest recorded session · {shownDate(recent[0].started_at, timezone)}</div><SetsTable sets={recent[0].workout_sets}/><p className="muted small">Recorded values only. Missing load is not zero volume. Open history for earlier sessions.</p></> : <p className="muted">No recorded sets in this interval.</p>}</>
}
