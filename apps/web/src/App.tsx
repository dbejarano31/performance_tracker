import { useCallback, useEffect, useRef, useState } from 'react'
import type { HealthDayLoader, HealthRangeLoader } from '../../../packages/contracts/health-browser'
import type { BrowserSnapshot } from '../../../packages/contracts/browser'
import { localDay, shiftDay, trainingSummary, type MetricOptions } from '../../../packages/metrics/training'
import { AccessDenied, SessionExpired, nativeBridge, type Backend, type FixtureState } from './lib/backend'

import { ouraIntegration } from '../../../packages/contracts/oura'
import { HealthPanel, HealthSourceSettings, type HealthSources, type HealthDiagnostics, type HealthRangeCache } from './HealthPanel'
import { Cockpit, ThemeControl } from './Cockpit'
import { AthleteOverview } from './AthleteOverview'
import { UiIcon } from './UiIcon'

type View = 'overview' | 'health' | 'settings'
const views: { id: View; label: string; path: string; icon: string }[] = [
  { id: 'overview', label: 'Overview', path: '/', icon: '◫' },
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
      setMessage(result === 'connected' ? 'Hevy is connected. Automatic synchronization will begin shortly.' : result === 'blocked' ? 'Hevy testing is not enabled yet.' : 'Hevy sign-in did not complete. Try connecting again.')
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
  return <div className={`app-layout${nativeBridge() ? ' native-app' : ''}${redesignPreview ? ' athlete-app' : ''}${sidebarOpen ? '' : ' sidebar-closed'}`}>
    {redesignPreview && <a className="skip-link" href="#main-content">Skip to content</a>}
    {mobile && sidebarOpen && <button className="sidebar-backdrop" aria-label="Close navigation" tabIndex={-1} onClick={() => { setSidebarOpen(false); sidebarToggle.current?.focus() }}/> }
    <aside className="sidebar" aria-label="Workspace sidebar">
      <button ref={sidebarToggle} className="sidebar-toggle" aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'} aria-expanded={sidebarOpen} aria-controls="workspace-sidebar" onClick={() => setSidebarOpen(open => !open)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg></button>
      <div id="workspace-sidebar" className="sidebar-content" hidden={!sidebarOpen}>
      <a className="brand" href="/" aria-label="Performance Tracker home" onClick={e => { e.preventDefault(); navigate('overview') }}><span className="brand-mark">{redesignPreview ? 'PT' : <>p<span>t</span></>}</span><span className="brand-name">Performance<br/><strong>Tracker</strong></span></a>
      <div className="nav-label">YOUR WORKSPACE</div>
      <nav aria-label="Main navigation">{views.filter(v => !redesignPreview || v.id !== 'health' || !!snapshot?.health?.connections.length).map(v => <a key={v.id} href={v.path} title={v.label} aria-label={v.label} aria-current={view === v.id ? 'page' : undefined} onClick={e => { e.preventDefault(); navigate(v.id) }}>{redesignPreview ? <UiIcon name={v.id}/> : <span aria-hidden="true">{v.icon}</span>}{redesignPreview ? <span className="nav-text">{v.id === 'settings' ? 'Settings' : v.label}</span> : v.label}</a>)}</nav>
      {!redesignPreview && <><div className="sidebar-connections"><div className="nav-label">DATA SOURCES</div><div><span>Hevy</span><span className={snapshot?.connections.some(c => c.provider === 'hevy' && c.connection_status === 'connected') ? 'source-indicator connected' : 'source-indicator'}/></div><div><span>Apple Health</span><small>{snapshot?.health?.connections.length ? 'Paired' : 'Not paired'}</small></div><div><span>Oura</span><small>Not connected</small></div></div><div className="sidebar-bottom"><ThemeControl/><span className="live-dot"/> Private by design<p>Your records. Your perspective.</p></div></>}
      </div>
    </aside>
    <div className="workspace" inert={mobile && sidebarOpen}>
      <header className="topbar"><div className="workspace-heading"><span className="breadcrumb">{redesignPreview ? 'Performance Tracker' : <>Workspace <span>/</span> {views.find(v => v.id === view)?.label}</>}</span></div><div className="identity"><span className="pill">{backend.mode === 'fixtures' ? 'Synthetic preview' : 'Private workspace'}</span>{snapshot && <div className="account-display" aria-label="Signed-in account"><span className="avatar" aria-hidden="true">{(snapshot.profile.display_name?.trim() || 'U')[0].toUpperCase()}</span><span>{snapshot.profile.display_name?.trim() || 'Your account'}</span></div>}{!nativeBridge() && <button className="text-button" disabled={!snapshot || refreshing} onClick={() => { setRefreshing(true); refreshInPlace.current = true; setRevision(n => n + 1) }}>{redesignPreview ? <UiIcon name="refresh"/> : '↻'} {refreshing ? 'Refreshing…' : 'Refresh'}</button>}<button className="text-button" onClick={() => void signOut()}>Sign out</button></div></header>
      {backend.mode === 'fixtures' && <div className="preview-bar"><span><strong>Demo workspace</strong> · Invented records only</span><details className="demo-tools"><summary>Demo tools</summary><div><label>Test identity <select aria-label="Preview identity" value={previewOwner} onChange={e => preview(e.target.value as 'one' | 'two')}><option value="one">Alex</option><option value="two">Sam</option></select></label><label>State <select aria-label="Preview state" value={previewState} onChange={e => preview(previewOwner, e.target.value as FixtureState)}>{['ready','empty','partial','stale','reconnect','denied','error'].map(s => <option key={s}>{s}</option>)}</select></label></div></details></div>}
      <main id="main-content">
        {!online ? <State title="You’re offline" text="Your training data requires a connection. Detailed records are not stored for offline use."/> : status === 'loading' ? <State title="Opening your workspace…" text="Checking access and loading your records."/> : status === 'signed-out' ? <div className="welcome"><span className="eyebrow">A CLEARER VIEW OF YOUR TRAINING</span><h1>Your training,<br/><em>in perspective.</em></h1><p>A private home for your workout history.<br/>See what you recorded, where it came from,<br/>and how current it is.</p><div className="login-panel"><h2>{backend.mode === 'fixtures' ? 'Explore the workspace' : 'Welcome back'}</h2><p>{backend.mode === 'fixtures' ? 'Try the dashboard with two independent synthetic identities. No account or tracker connection needed.' : 'Sign in with your invited account to continue.'}</p>{backend.mode === 'fixtures' ? <button className="primary" onClick={() => preview()}>Open demo workspace <span aria-hidden="true">↗</span></button> : <><button className="primary" onClick={() => void login('google')}>Continue with Google</button><button className="secondary" onClick={() => void login('azure')}>Continue with Microsoft</button></>}<small>{backend.mode === 'fixtures' ? 'Nothing you see here is real health data.' : 'Access is limited to invited, verified identities.'}</small></div></div> : status === 'denied' ? <State title="Access not granted" text="This account does not have access to the workspace. Sign out and use an invited account."/> : status === 'error' ? <State title="We couldn’t open your workspace" text="Your records have been cleared from this screen. Check your connection and try again."><button className="primary" onClick={() => setRevision(n => n + 1)}>Try again</button></State> : snapshot ? <Dashboard redesignPreview={redesignPreview} loadHealthDay={backend.loadHealthDay} loadHealthRange={backend.loadHealthRange} key={snapshot.profile.user_id} snapshot={snapshot} view={view} navigate={navigate} demo={backend.mode === 'fixtures'} connectHevy={backend.connectHevy ? () => void connectHevy() : undefined} connecting={connecting} importHevy={backend.importHevy ? () => void importHevy() : undefined} reload={() => setRevision(n => n + 1)}/> : null}
        {message && <div role="alert" className="notice warning">{message}<button className="text-button" onClick={() => void signOut()}>Sign out</button></div>}
      </main>
      {nativeBridge() && snapshot && <nav className="native-bottom-nav" aria-label="App navigation">{views.map(item => <button key={item.id} aria-current={view === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}><UiIcon name={item.id}/><span>{item.id === 'settings' ? 'Connections' : item.label}</span></button>)}</nav>}
      <footer>PERFORMANCE TRACKER <span>Private training context · {backend.mode === 'fixtures' ? 'Synthetic preview' : 'Read-only records'}</span></footer>
    </div>
  </div>
}
function State({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return <section className="state" role="status"><span className="state-symbol" aria-hidden="true">◎</span><h1>{title}</h1><p>{text}</p>{children}</section>
}
function Dashboard({ snapshot, view, navigate, demo, connectHevy, connecting, importHevy, reload, loadHealthDay, loadHealthRange, redesignPreview }: { redesignPreview: boolean; loadHealthDay?: HealthDayLoader; loadHealthRange?: HealthRangeLoader; snapshot: BrowserSnapshot; view: View; navigate: (v: View) => void; demo: boolean; connectHevy?: () => void; connecting: boolean; importHevy?: () => void; reload: () => void }) {
  const timezone = snapshot.profile.timezone
  const today = localDay(new Date().toISOString(), timezone)
  const [healthSources, updateHealthSources] = useState<HealthSources>({})
  useEffect(() => {
    let active = true
    void nativeBridge()?.postMessage('sources').then(value => {
      if (active && value) updateHealthSources(JSON.parse(value) as HealthSources)
    }).catch(() => {})
    return () => { active = false }
  }, [])
  const setHealthSources = (sources: HealthSources) => {
    healthDiagnostics.current=[]
    updateHealthSources(sources)
    void nativeBridge()?.postMessage('sources:' + JSON.stringify(sources)).catch(() => {})
  }
  const healthDiagnostics = useRef<HealthDiagnostics>([])
  const healthRangeCache = useRef<HealthRangeCache>({key:'',data:new Map()})
  const reportHealthDiagnostics = useCallback((data:HealthDiagnostics)=>{ healthDiagnostics.current=data },[])
  const [period, setPeriod] = useState('28')
  const [start, setStart] = useState(shiftDay(today, -27))
  const [end, setEnd] = useState(shiftDay(today, 1))
  const [exercise, setExercise] = useState('all')
  const [includeWarmups, setIncludeWarmups] = useState(false)
  useEffect(() => {
    if (period !== 'custom') {
      setStart(shiftDay(today, 1 - Number(period)))
      setEnd(shiftDay(today, 1))
    }
  }, [today, period])
  const metricOptions: MetricOptions = { includeWarmups, exerciseId: exercise === 'all' ? undefined : exercise }
  const connection = snapshot.connections.find(c => c.provider === 'hevy')
  const earliest = connection ? localDay(connection.backfill_start_at, timezone) : undefined
  const invalid = !start || !end || start >= end || (earliest !== undefined && start < earliest)
  const exercises = Array.from(new Map(snapshot.workouts.flatMap(w => w.workout_exercises.map(e => [e.catalog_id, e.name] as const))).entries())
  const filtered = invalid ? [] : snapshot.workouts.filter(w => { const day = localDay(w.started_at, timezone); return day >= start && day < end && (exercise === 'all' || w.workout_exercises.some(e => e.catalog_id === exercise)) }).sort((a,b) => b.started_at.localeCompare(a.started_at))
  const stale = !connection?.last_successful_sync_at || Date.now() - Date.parse(connection.last_successful_sync_at) > 30 * 60000
  const incomplete = !connection?.backfill_complete || connection.is_partial || snapshot.truncated || (!!earliest && start <= earliest)
  const status = !connection ? 'Not connected' : connection.connection_status === 'needs_reconnect' ? 'Reconnect needed' : connection.connection_status !== 'connected' ? 'Not connected' : stale ? 'Stale data' : connection.last_error_code ? 'Degraded' : incomplete ? (demo ? 'Import in progress' : 'Partial history') : 'Up to date'
  const choosePeriod = (value: string) => { setPeriod(value); if (value !== 'custom') { setStart(shiftDay(today, 1 - Number(value))); setEnd(shiftDay(today, 1)) } }
  const overviewTitle = !connection || !filtered.length ? 'Training overview'
    : incomplete ? 'Training history is still importing'
    : `${filtered.length} workouts ${period === 'custom' ? 'in this interval' : `in the last ${period} days`}`
  const title = view === 'overview' ? redesignPreview ? overviewTitle : 'Your cockpit'
    : view === 'health' ? 'Health' : 'Connections & settings'
  const openHevy = () => {
    const bridge = nativeBridge()
    if (bridge) void bridge.postMessage('hevy')
    else window.open('https://hevy.com/profile', '_blank', 'noopener,noreferrer')
  }
  const hevyHistory = <section className="panel recent-sessions"><div className="panel-heading"><h2>Recent sessions</h2><a className="text-button accent" href="https://hevy.com/profile" target="_blank" rel="noopener noreferrer" onClick={event=>{if(nativeBridge()){event.preventDefault();openHevy()}}}>View history in Hevy ↗</a></div><strong>{filtered.length}</strong><span> workouts</span></section>
  const latestTraining = trainingSummary(filtered,metricOptions)
  return <>
    <div className="page-heading"><h1>{title}</h1></div>
    {(view === 'overview' || view === 'health') && <>
      <div className="filterbar"><div className="segmented" aria-label="Date range">{['7','28','90','custom'].map(p => <button key={p} aria-pressed={period === p} onClick={() => choosePeriod(p)}>{p === 'custom' ? 'Custom' : `${p} days`}</button>)}</div></div>
      {period === 'custom' && <div className="date-inputs"><label>Start date (inclusive)<input type="date" min={earliest} value={start} onChange={e=>setStart(e.target.value)}/></label><label>End date (exclusive)<input type="date" min={start} value={end} onChange={e=>setEnd(e.target.value)}/></label></div>}
      {invalid && <div role="alert" className="notice warning">Choose an end date after the start date, within retained coverage.</div>}
    </>}
    {view === 'overview' && redesignPreview && <AthleteOverview workouts={filtered} timezone={timezone} start={start} end={end} options={metricOptions} incomplete={incomplete} connected={connection?.connection_status === 'connected'}
      selectDates={(from,to)=>{setStart(from);setEnd(to);setPeriod('custom')}} openWorkouts={openHevy} recent={hevyHistory}
    />}
    {view === 'overview' && !redesignPreview && <Cockpit sharedCache={healthRangeCache} onDiagnostics={reportHealthDiagnostics} availableWorkouts={snapshot.workouts.filter(w => exercise === 'all' || w.workout_exercises.some(e => e.catalog_id === exercise))} sources={healthSources} loadHealthDay={loadHealthDay} loadHealthRange={loadHealthRange} health={snapshot.health} workouts={filtered} options={metricOptions} incomplete={incomplete} timezone={timezone} start={start} end={end} recent={hevyHistory}/>}
    {view === 'health' && <HealthPanel compact sharedCache={healthRangeCache} onDiagnostics={reportHealthDiagnostics} sources={healthSources} start={start} end={end} loadDay={loadHealthDay} loadRange={loadHealthRange} health={snapshot.health} timezone={timezone}/>}
    {view === 'settings' && <>
      <section className="panel" aria-label="Oura integration"><div className="panel-heading"><div><h2>Oura</h2><p>Sleep and daily activity · setup pending</p></div><span className="source-tag">Not connected</span></div><p className="muted">The connector scaffold is in place. Live authorization and import are not enabled yet.</p><dl className="settings-list"><div><dt>Planned datasets</dt><dd>{ouraIntegration.datasets.join(', ')}</dd></div><div><dt>Access</dt><dd>Read-only · {ouraIntegration.scopes.join(', ')} scope</dd></div><div><dt>Initial history</dt><dd>90 days, then accumulating history</dd></div></dl><p className="muted small">Active and total calories stay separate. Oura sleep records retain their source dates; readings will not be mixed with Apple Health automatically.</p><button className="secondary" disabled>Connect Oura · setup pending</button></section>
      <section className="panel" aria-label="Training metric settings"><h2>Training metrics</h2>
        <label className="exercise-filter">Exercise<select aria-label="Filter by exercise" value={exercise} onChange={e=>setExercise(e.target.value)}><option value="all">All exercises</option>{exercises.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
        <label className="volume-toggle"><input type="checkbox" checked={includeWarmups} onChange={e=>setIncludeWarmups(e.target.checked)}/>Include warmups in volume</label>
        <dl className="settings-list"><div><dt>Selected interval</dt><dd>{start} – {shiftDay(end,-1)}</dd></div><div><dt>Recorded workouts</dt><dd>{latestTraining.workoutCount}</dd></div><div><dt>Excluded volume sets</dt><dd>{latestTraining.excludedSets}</dd></div><div><dt>Unavailable workout durations</dt><dd>{latestTraining.missingDurations}</dd></div><div><dt>Coverage</dt><dd>{incomplete?'Partial history':'Imported history'}{stale?' · Stale':''}</dd></div></dl>
        <p className="muted small">Volume uses eligible external load × repetitions. Workout time includes rests and covers whole sessions. Empty dates remain unknown when history is partial. Hevy stores the individual workout history.</p>
      </section>
      <HealthSourceSettings diagnostics={healthDiagnostics.current} timezone={timezone} health={snapshot.health} sources={healthSources} onChange={setHealthSources}/>
      <section className="panel"><div className="panel-heading"><div><h2>Apple Health</h2><p>{snapshot.health?.connections.length ? 'Connected · automatic updates' : 'Connect your iPhone'}</p></div>{nativeBridge() && <button className="secondary" onClick={()=>void nativeBridge()?.postMessage('connections')}>Manage phone</button>}</div><p className="muted">Health readings update automatically when iOS makes them available. Keep your private hub reachable.</p></section>
      <section className="panel"><div className="panel-heading"><div><h2>Hevy</h2><p>Read-only training source</p></div><span className="source-logo">H</span></div><dl className="settings-list"><div><dt>Connection</dt><dd>{status}{demo && ' · simulated'}</dd></div><div><dt>Coverage begins</dt><dd>{connection ? shownDate(connection.backfill_start_at, timezone) : 'No imported history'}</dd></div><div><dt>Initial backfill</dt><dd>{connection?.backfill_complete ? 'Complete' : 'Not complete'} · {connection?.is_partial ? 'Partial coverage' : 'See source status'}</dd></div><div><dt>Latest workout</dt><dd>{shownDate(snapshot.workouts.map(w=>w.started_at).sort().at(-1) ?? null, timezone)}</dd></div><div><dt>Last attempt</dt><dd>{shownDate(connection?.last_attempt_at ?? null, timezone)}</dd></div><div><dt>Last successful check</dt><dd>{shownDate(connection?.last_successful_sync_at ?? null, timezone)}</dd></div><div><dt>Last reconciliation</dt><dd>{shownDate(connection?.last_successful_reconciliation_at ?? null, timezone)}</dd></div></dl><div className="notice">{demo ? 'These timestamps are invented examples.' : 'Workout checks run automatically while the private hub is online. Coverage remains partial until reconciliation is verified.'}</div><button className="secondary" disabled={!connectHevy || connecting} onClick={connectHevy}>{connectHevy ? connecting ? 'Opening Hevy…' : connection?.connection_status === 'connected' ? 'Reauthorize Hevy' : 'Connect Hevy' : demo ? 'Connect Hevy · not available yet' : 'Manage Hevy on your Mac'}</button></section>
      <div className="content-grid"><section className="panel"><h2>Application preferences</h2><p className="muted">Current profile settings. Editing arrives in a later slice.</p><dl className="settings-list"><div><dt>Display name</dt><dd>{snapshot.profile.display_name || 'Not set'}</dd></div><div><dt>Timezone</dt><dd>{timezone}</dd></div><div><dt>Display units</dt><dd>{snapshot.profile.preferred_unit_system}</dd></div></dl></section><section className="panel"><h2>Agent access</h2><p className="muted">Your Hermes instance will receive its own revocable, read-only app credential.</p><div className="notice">Credential creation and connection instructions are not available yet. No agent currently has access through this app.</div><button className="secondary" disabled>Create credential · not available yet</button></section></div>
      <section className="panel"><h2>Data lifecycle</h2><p className="muted">Disconnect will remove imported provider data and credentials. Account deletion will revoke app access and remove app-controlled copies. Information already retrieved into independently managed Hermes or chat systems remains outside this app’s deletion control.</p><p className="muted">These operations are not available in this preview. Daily backups and deletion completion must be validated before the hosted pilot.</p></section>
    </>}
  </>
}
