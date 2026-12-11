import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../../../packages/contracts/database.generated'
import type { BrowserSnapshot } from '../../../../packages/contracts/browser'
import { healthMetrics } from '../../../../packages/contracts/apple-health'
import { healthDateBounds } from '../../../../packages/metrics/health'
import type { HealthDayLoader } from '../../../../packages/contracts/health-browser'
import type { HealthSnapshot } from '../../../../packages/contracts/health-browser'
import { buildAuthCallbackUrl, safeNextPath } from './auth-routing'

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
  importHevy?: (signal: AbortSignal) => Promise<string>;
  preview?: (owner: 'one' | 'two', state: FixtureState) => void;
}
export class AccessDenied extends Error {}
export class SessionExpired extends Error {}

export function createSupabaseBackend(url: string, key: string): Backend {
  // Auth persistence is permitted; workout responses remain in memory only.
  const client = createClient<Database>(url, key, {
    auth: { flowType: 'pkce', detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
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
      const { data: session, error: sessionError } = await client.auth.getSession()
      if (sessionError) throw new Error('Session unavailable')
      if (!session.session) return null
      const { data: identity, error: identityError } = await client.auth.getUser()
      if (identityError || !identity.user) throw new SessionExpired()
      const { data: profile, error: enrollmentError } = await client.rpc('activate_profile').abortSignal(signal)
      if (enrollmentError) {
        if (enrollmentError.code === '42501') throw new AccessDenied()
        throw new Error('Enrollment unavailable')
      }
      if (!profile || profile.user_id !== identity.user.id) throw new AccessDenied()
      const [workouts, connections, healthConnections, healthStreams, ...healthPages] = await Promise.all([
        client.from('workouts').select('id,name,started_at,ended_at,duration_seconds,notes,workout_exercises(id,catalog_id,exercise_catalog(provider_type,load_semantics),source_position,name,workout_sets(source_position,source_type,repetitions,external_load_kg,source_load_kg,load_semantics))')
          .order('started_at', { ascending: false }).limit(501).abortSignal(signal),
        client.from('provider_connections').select('id,provider,connection_status,backfill_start_at,backfill_complete,is_partial,last_attempt_at,last_successful_sync_at,last_successful_reconciliation_at,last_error_code,backfill_next_page,backfill_scan_complete')
          .abortSignal(signal),
        client.from('apple_health_connections').select('id,connected,backfill_start_at').abortSignal(signal),
        client.from('apple_health_streams').select('connection_id,metric,last_acknowledged_at,is_partial').abortSignal(signal),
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
      return { profile, health, workouts: (workouts.data ?? []).slice(0, 500), connections: connections.data ?? [], truncated: (workouts.data?.length ?? 0) > 500 }
    },
    async loadHealthDay(day, timezone, signal) {
      const bounds=healthDateBounds(day,timezone)
      const samples: HealthSnapshot['samples']=[],truncated: HealthSnapshot['truncated']=[]
      const readMetric=async(metric: typeof healthMetrics[number], lower: string, awakeOnly=false)=>{
        let count=0
        for(let page=0;page<10;page++) {
          let query=client.from('apple_health_samples')
            .select('id,connection_id,metric,source_id,started_at,ended_at,source_bundle_id,source_name,source_version,value,unit,category,mapping_version,imported_at',{count:'exact'})
            .eq('metric',metric).lt('started_at',bounds.end).gte('ended_at',lower)
          if(awakeOnly)query=query.eq('category','awake')
          const result=await query.order('started_at',{ascending:false}).order('id',{ascending:false}).range(page*1000,(page+1)*1000-1).abortSignal(signal)
          if(result.error)throw new Error('Health data unavailable')
          samples.push(...(result.data ?? []) as HealthSnapshot['samples']);count+=result.data?.length ?? 0
          if((result.data?.length ?? 0)<1000 || (result.count!==null && count>=result.count))return
        }
        truncated.push(metric)
      }
      await Promise.all(healthMetrics.map(async metric=>{
        await readMetric(metric,bounds.start)
        if(metric==='sleep') {
          // A night is assigned to its wake date. Awake intervals before midnight
          // must also be fetched when they overlap the selected night's sleep.
          const nights=samples.filter(s=>s.metric==='sleep'&&s.category?.startsWith('asleep_')&&Date.parse(s.ended_at)>=Date.parse(bounds.start)&&Date.parse(s.ended_at)<Date.parse(bounds.end))
          const earliest=nights.map(s=>s.started_at).sort()[0]
          if(earliest && Date.parse(earliest)<Date.parse(bounds.start))await readMetric('sleep',earliest,true)
        }
      }))
      const {data:invited,error}=await client.rpc('is_invited').abortSignal(signal)
      if(error||!invited)throw new AccessDenied()
      return {samples:[...new Map(samples.map(sample=>[sample.id,sample])).values()],truncated:[...new Set(truncated)]}
    },
    async signIn(provider) {
      const next = safeNextPath(location.pathname + location.search)
      const redirect = new URL(buildAuthCallbackUrl(location.origin))
      sessionStorage.setItem('pt-auth-next', next)
      const { error } = await client.auth.signInWithOAuth({
        provider, options: { redirectTo: redirect.toString(), ...(provider === 'azure' ? { scopes: 'email' } : {}) },
      })
      if (error) throw new Error('Sign-in is unavailable. Please try again.')
    },
    async importHevy(signal) {
      const { data,error } = await client.auth.getSession()
      if(error||!data.session) throw new SessionExpired()
      const response=await fetch(functionUrl('hevy-sync'),{
        method:'POST',credentials:'include',cache:'no-store',signal,
        headers:{Authorization:`Bearer ${data.session.access_token}`,apikey:key},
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
