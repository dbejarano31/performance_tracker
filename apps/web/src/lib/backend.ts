import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../../../packages/contracts/database.generated'
import type { BrowserSnapshot } from '../../../../packages/contracts/browser'
import { healthMetrics } from '../../../../packages/contracts/apple-health'
import { shiftDay } from '../../../../packages/metrics/training'
import { healthDateBounds } from '../../../../packages/metrics/health'
import type { HealthDayLoader, HealthRangeLoader, HealthDay } from '../../../../packages/contracts/health-browser'
import type { HealthSnapshot } from '../../../../packages/contracts/health-browser'
import { buildAuthCallbackUrl, safeNextPath } from './auth-routing'

type NativeBridge = { postMessage(action: string): Promise<string | null> }
export const nativeBridge = () => (window as Window & { webkit?: { messageHandlers?: { tracker?: NativeBridge } } }).webkit?.messageHandlers?.tracker

export type FixtureState = 'ready' | 'empty' | 'partial' | 'stale' | 'reconnect' | 'denied' | 'error'
export type Backend = {
  mode: 'fixtures' | 'supabase';
  subscribe(listener: () => void): () => void;
  initialize(): Promise<void>;
  load(signal: AbortSignal): Promise<BrowserSnapshot | null>;
  signIn(provider: 'google' | 'azure'): Promise<void>;
  signOut(): Promise<void>;
  connectHevy?: (signal: AbortSignal) => Promise<void>;
  loadHealthDay?: HealthDayLoader;
  loadHealthRange?: HealthRangeLoader;
  importHevy?: (signal: AbortSignal) => Promise<string>;
  preview?: (owner: 'one' | 'two', state: FixtureState) => void;
}
export class AccessDenied extends Error {}
export class SessionExpired extends Error {}

export function createSupabaseBackend(url: string, key: string): Backend {
  // Auth persistence is permitted; workout responses remain in memory only.
  const bridge = nativeBridge()
  const client = createClient<Database>(url, key, {
    auth: { flowType: 'pkce', detectSessionInUrl: false, ...(bridge ? { persistSession: false, autoRefreshToken: false } : {}) },
    global: { fetch: async (input, init) => {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
      if (bridge) {
        const destination = new URL(input instanceof Request ? input.url : input, url)
        if (destination.origin !== new URL(url).origin) throw new Error('Invalid native request destination')
        const token = await bridge.postMessage('token')
        if (!token) throw new SessionExpired()
        headers.set('Authorization', 'Bearer ' + token)
      }
      return fetch(input, { ...init, headers, cache: 'no-store', ...(bridge ? { redirect: 'error' } : {}) })
    } },
  })
  // Local Kong handles OPTIONS before the function and returns wildcard CORS.
  // The local Vite proxy keeps cookie-bearing requests on the frontend origin.
  const functionUrl = (name: string) => {
    const local=location.hostname==='127.0.0.1' && new URL(url).origin==='http://127.0.0.1:54321'
    return local ? `/functions/v1/${name}` : `${url.replace(/\/$/,'')}/functions/v1/${name}`
  }
  const backend: Backend = {
    mode: 'supabase',
    subscribe(listener) {
      if (bridge) return () => {}
      let previous: string | null | undefined
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        const identity=session?.user.id??null
        // The SDK reconfirms the same session on focus/getSession. Those events
        // must not cancel an in-flight connection for the same identity.
        if(identity!==previous){previous=identity;queueMicrotask(listener)}
      })
      return () => data.subscription.unsubscribe()
    },
    async initialize() {
      const params = new URLSearchParams(location.search)
      if (location.pathname === '/auth/callback') {
        const code = params.get('code')
        const failed = params.has('error')
        const next = sessionStorage.getItem('pt-auth-next')
        sessionStorage.removeItem('pt-auth-next')
        history.replaceState(null, '', safeNextPath(next))
        if (failed || !code) throw new Error('Sign-in did not complete. Please try again.')
        const { error } = await client.auth.exchangeCodeForSession(code)
        if (error) throw new Error('Sign-in could not be completed. Please try again.')
      }
    },
    async load(signal) {
      const token = bridge ? await bridge.postMessage('token') : undefined
      if (bridge && !token) return null
      if (!bridge) {
        const { data: session, error: sessionError } = await client.auth.getSession()
        if (sessionError) throw new Error('Session unavailable')
        if (!session.session) return null
      }
      const { data: identity, error: identityError } = await client.auth.getUser(token ?? undefined)
      if (identityError || !identity.user) throw new SessionExpired()
      const { data: profile, error: enrollmentError } = await client.rpc('activate_profile').abortSignal(signal)
      if (enrollmentError) {
        if (enrollmentError.code === '42501') throw new AccessDenied()
        throw new Error('Enrollment unavailable')
      }
      if (!profile || profile.user_id !== identity.user.id) throw new AccessDenied()
      const [workouts, connections, healthConnections, healthStreams, ...healthPages] = await Promise.all([
        client.from('workouts').select('id,started_at,ended_at,duration_seconds,workout_exercises(id,catalog_id,exercise_catalog(provider_type,load_semantics),source_position,name,workout_sets(source_position,source_type,repetitions,external_load_kg,source_load_kg,load_semantics))')
          .order('started_at', { ascending: false }).limit(501).abortSignal(signal),
        client.from('provider_connections').select('id,provider,connection_status,backfill_start_at,backfill_complete,is_partial,last_attempt_at,last_successful_sync_at,last_successful_reconciliation_at,last_error_code,backfill_next_page,backfill_scan_complete')
          .abortSignal(signal),
        client.from('apple_health_connections').select('id,connected,backfill_start_at').abortSignal(signal),
        client.from('apple_health_streams').select('connection_id,metric,last_acknowledged_at,is_partial,data_revision').abortSignal(signal),
        ...healthMetrics.map(metric=>client.from('apple_health_samples')
          .select('id,connection_id,metric,source_id,started_at,ended_at,source_bundle_id,source_name,source_version,value,unit,category,mapping_version,imported_at',{count:'exact'})
          .eq('metric',metric).order('started_at',{ascending:false}).order('id',{ascending:false}).limit(1000).abortSignal(signal)),
      ])
      if (healthConnections.error || healthStreams.error || healthPages.some(page=>page.error)) throw new Error('Health data unavailable')
      const health: HealthSnapshot = {
        connections: healthConnections.data ?? [], streams: (healthStreams.data ?? []) as HealthSnapshot['streams'],
        samples: healthPages.flatMap(page=>page.data ?? []) as HealthSnapshot['samples'],
        truncated: healthMetrics.filter((_,index)=>healthPages[index].count === null ? (healthPages[index].data?.length ?? 0) === 1000 : healthPages[index].count! > (healthPages[index].data?.length ?? 0)),
      }
      if (workouts.error || connections.error) throw new Error('Data unavailable')
      // Enrollment may have been revoked during the queries. Do not retain earlier results.
      const { data: stillInvited, error } = await client.rpc('is_invited').abortSignal(signal)
      if (error) throw new Error('Enrollment unavailable')
      if (!stillInvited) throw new AccessDenied()
      return { profile, health, workouts: (workouts.data ?? []).slice(0, 500).map(workout=>({...workout,name:'',notes:null})), connections: connections.data ?? [], truncated: (workouts.data?.length ?? 0) > 500 }
    },
    async loadHealthDay(day, timezone, signal) {
      return (await backend.loadHealthRange!(day, shiftDay(day, 1), timezone, signal))[day]
    },
    async loadHealthRange(start, end, timezone, signal) {
      const days: { day: string; start: number; end: number }[] = []
      const span = (Date.parse(end) - Date.parse(start)) / 86400000
      if (!Number.isInteger(span) || span < 1 || span > 7) throw new Error('Invalid health interval')
      healthDateBounds(end,timezone)
      for (let day = start; day < end; day = shiftDay(day, 1)) {
        const bounds = healthDateBounds(day, timezone)
        days.push({ day, start: Date.parse(bounds.start), end: Date.parse(bounds.end) })
      }
      const rangeStart = new Date(days[0].start).toISOString()
      const rangeEnd = new Date(days.at(-1)!.end).toISOString()
      const samples: HealthSnapshot['samples'] = [], truncated: HealthSnapshot['truncated'] = []
      const readMetric = async (metric: typeof healthMetrics[number], lower: string, awakeOnly = false) => {
        let count = 0
        for (let page = 0; page < 10 * days.length; page++) {
          let query = client.from('apple_health_samples')
            .select('id,connection_id,metric,source_id,started_at,ended_at,source_bundle_id,source_name,source_version,value,unit,category,mapping_version,imported_at',{count:'exact'})
            .eq('metric',metric).lt('started_at',rangeEnd).gte('ended_at',lower)
          if (awakeOnly) query = query.eq('category','awake')
          const result = await query.order('started_at',{ascending:false}).order('id',{ascending:false}).range(page*1000,(page+1)*1000-1).abortSignal(signal)
          if (result.error) throw new Error('Health data unavailable')
          samples.push(...(result.data ?? []) as HealthSnapshot['samples'])
          count += result.data?.length ?? 0
          if ((result.data?.length ?? 0)<1000 || (result.count!==null && count>=result.count)) return
        }
        truncated.push(metric)
      }
      await Promise.all(healthMetrics.map(async metric => {
        await readMetric(metric, rangeStart)
        if (metric === 'sleep') {
          const nights = samples.filter(s=>s.metric==='sleep'&&s.category?.startsWith('asleep_')&&Date.parse(s.ended_at)>=days[0].start&&Date.parse(s.ended_at)<days.at(-1)!.end)
          const earliest = nights.map(s=>s.started_at).sort()[0]
          if (earliest && Date.parse(earliest)<days[0].start) await readMetric('sleep',earliest,true)
        }
      }))
      const {data:invited,error} = await client.rpc('is_invited').abortSignal(signal)
      if (error || !invited) throw new AccessDenied()
      const timed = [...new Map(samples.map(sample=>[sample.id,sample])).values()].map(sample => ({ sample, start: Date.parse(sample.started_at), end: Date.parse(sample.ended_at) }))
      const result: Record<string, HealthDay> = {}
      for (const day of days) {
        const selected = timed.filter(s=>s.start<day.end&&s.end>=day.start)
        const earliestSleep = Math.min(day.start, ...selected.filter(s=>s.sample.metric==='sleep'&&s.sample.category?.startsWith('asleep_')&&s.end>=day.start&&s.end<day.end).map(s=>s.start))
        if (earliestSleep < day.start) selected.push(...timed.filter(s=>s.sample.metric==='sleep'&&s.sample.category==='awake'&&s.start<day.start&&s.end>=earliestSleep))
        result[day.day] = { samples: [...new Map(selected.map(s=>[s.sample.id,s.sample])).values()], truncated: [...new Set(truncated)] }
      }
      return result
    },
    async signIn(provider) {
      if (bridge) { await bridge.postMessage('signin'); location.reload(); return }
      const next = safeNextPath(location.pathname + location.search)
      const redirect = new URL(buildAuthCallbackUrl(location.origin))
      sessionStorage.setItem('pt-auth-next', next)
      const { error } = await client.auth.signInWithOAuth({
        provider, options: { redirectTo: redirect.toString(), ...(provider === 'azure' ? { scopes: 'email' } : {}) },
      })
      if (error) throw new Error('Sign-in is unavailable. Please try again.')
    },
    async importHevy(signal) {
      const token = bridge ? await bridge.postMessage('token') : (await client.auth.getSession()).data.session?.access_token
      if(!token) throw new SessionExpired()
      const response=await fetch(functionUrl('hevy-sync'),{
        method:'POST',credentials:'include',cache:'no-store',signal,
        headers:{Authorization:`Bearer ${token}`,apikey:key},
      })
      if(!response.ok) throw new Error(response.status===429 ? 'Hevy rate limit reached. Wait before trying again.' : 'The import could not be started. Please try again.')
      const result=await response.json()
      return result.status==='queued' ? 'Import queued. This batch runs in the background; use Reload records in a moment.' : result.status==='busy' ? 'A batch is already running. Reload records in a moment.' : result.status==='scan_complete' ? 'Initial scan finished. Coverage still needs reconciliation validation.' : 'Connect or reauthorize Hevy before importing.'
    },
    async connectHevy(signal) {
      const { data,error } = await client.auth.getSession()
      if (error || !data.session) throw new SessionExpired()
      const response = await fetch(functionUrl('hevy-connect'), {
        method:'POST', credentials:'include', cache:'no-store', signal,
        headers:{Authorization:`Bearer ${data.session.access_token}`,apikey:key},
      })
      if (!response.ok) {
        if (response.status === 401) throw new SessionExpired()
        const body = await response.json().catch(()=>({}))
        throw new Error(body.error === 'provider_testing_not_enabled' ? 'Hevy testing is not enabled yet. The permitted-use check is still pending.' : 'Hevy connection is unavailable. Please try again.')
      }
      const body = await response.json()
      const destination = new URL(body.authorization_url)
      if(destination.origin!=='https://hevy.com' || destination.pathname!=='/oauth/authorize') throw new Error('Invalid authorization destination')
      if(!signal.aborted) location.assign(destination.toString())
    },
    async signOut() {
      // Clear this device even if a remote revocation request is unavailable.
      if (bridge) { await bridge.postMessage('signout'); return }
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) throw new Error('Sign-out could not complete. Please retry.')
    },
  }
  // Hevy's existing cookie callback is validated only for the loopback dashboard.
  if(new URL(url).hostname.endsWith('.ts.net')) {
    backend.connectHevy=undefined;backend.importHevy=undefined
  }
  return backend
}
