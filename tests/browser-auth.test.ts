// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { AccessDenied, createSupabaseBackend, SessionExpired } from '../apps/web/src/lib/backend'
import { healthDailySummary } from '../packages/metrics/health'
import type { HealthSample } from '../packages/contracts/health-browser'

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }))
function setup() {
  const client = {
    auth: {
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
      exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
      signInWithOAuth: vi.fn().mockResolvedValue({ error: null }),
      getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'owner' } } }, error: null }),
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'owner' } }, error: null }),
    },
    rpc: vi.fn().mockReturnValue({ abortSignal: vi.fn().mockResolvedValue({ data: null, error: { code: '42501' } }) }),
    from: vi.fn(),
  }
  vi.mocked(createClient).mockReturnValue(client as unknown as ReturnType<typeof createClient>)
  return { client, backend: createSupabaseBackend('https://development.example', 'public-test-key') }
}
beforeEach(() => { history.replaceState(null, '', '/'); sessionStorage.clear(); vi.clearAllMocks() })
afterEach(() => { history.replaceState(null, '', '/'); sessionStorage.clear(); vi.unstubAllGlobals() })

describe('Supabase browser authentication', () => {
  it('notifies identity changes without cancelling work on same-user session reconfirmation', async () => {
    const {client,backend}=setup()
    const listener=vi.fn();backend.subscribe(listener)
    const callback=client.auth.onAuthStateChange.mock.calls[0][0]
    callback('INITIAL_SESSION',{user:{id:'owner'}});await Promise.resolve()
    callback('SIGNED_IN',{user:{id:'owner'}});await Promise.resolve()
    callback('TOKEN_REFRESHED',{user:{id:'owner'}});await Promise.resolve()
    expect(listener).toHaveBeenCalledTimes(1)
    callback('SIGNED_IN',{user:{id:'other'}});await Promise.resolve()
    expect(listener).toHaveBeenCalledTimes(2)
    callback('SIGNED_OUT',null);await Promise.resolve()
    expect(listener).toHaveBeenCalledTimes(3)
  })
  it('uses the exact callback URI and stores only validated navigation state', async () => {
    const { client, backend } = setup()
    history.replaceState(null, '', '/workouts?exercise=press')
    await backend.signIn('azure')
    expect(sessionStorage.getItem('pt-auth-next')).toBe('/workouts?exercise=press')
    expect(client.auth.signInWithOAuth).toHaveBeenCalledWith({ provider: 'azure', options: { redirectTo: `${location.origin}/auth/callback`, scopes: 'email' } })
  })
  it('exchanges a callback code once and strips the code from the URL', async () => {
    const { client, backend } = setup()
    sessionStorage.setItem('pt-auth-next', '/workouts')
    history.replaceState(null, '', '/auth/callback?code=synthetic-code')
    await backend.initialize()
    await backend.initialize()
    expect(client.auth.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith('synthetic-code')
    expect(location.pathname).toBe('/workouts')
    expect(location.search).toBe('')
    expect(sessionStorage.getItem('pt-auth-next')).toBeNull()
  })
  it('clears failed callback parameters and rejects unsafe post-login destinations', async () => {
    const { client, backend } = setup()
    sessionStorage.setItem('pt-auth-next', '/\\attacker.example')
    history.replaceState(null, '', '/auth/callback?error=access_denied&error_description=private')
    await expect(backend.initialize()).rejects.toThrow('Sign-in did not complete')
    expect(location.pathname).toBe('/')
    expect(location.search).toBe('')
    expect(client.auth.exchangeCodeForSession).not.toHaveBeenCalled()
  })
  it('does not request records when enrollment is denied', async () => {
    const { client, backend } = setup()
    await expect(backend.load(new AbortController().signal)).rejects.toBeInstanceOf(AccessDenied)
    expect(client.from).not.toHaveBeenCalled()
  })
  it('uses the native owner token without persisting or refreshing web credentials', async () => {
    const postMessage = vi.fn().mockResolvedValue('synthetic-native-access')
    vi.stubGlobal('webkit', { messageHandlers: { tracker: { postMessage } } })
    const { client, backend } = setup()
    const options = vi.mocked(createClient).mock.calls[0][2]!
    expect(options.auth).toMatchObject({ persistSession: false, autoRefreshToken: false })
    await expect(backend.load(new AbortController().signal)).rejects.toBeInstanceOf(AccessDenied)
    expect(client.auth.getUser).toHaveBeenCalledWith('synthetic-native-access')
    expect(client.auth.getSession).not.toHaveBeenCalled()
    expect(client.from).not.toHaveBeenCalled()
    const transport = vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', transport)
    const nativeFetch = options.global!.fetch!
    await nativeFetch('https://development.example/rest/v1/workouts')
    expect(transport.mock.calls[0][1].headers.get('Authorization')).toBe('Bearer synthetic-native-access')
    expect(transport.mock.calls[0][1]).toMatchObject({ cache: 'no-store', redirect: 'error' })
    await expect(nativeFetch('https://other.example/')).rejects.toThrow('Invalid native request destination')
    expect(transport).toHaveBeenCalledTimes(1)
    await backend.signOut()
    expect(postMessage).toHaveBeenLastCalledWith('signout')
  })
  it('loads a health range in one query per metric with prior-night awake records and midnight overlaps', async () => {
    const {client, backend} = setup()
    const base: HealthSample = {id:'sleep',source_id:'synthetic',connection_id:'connection',metric:'sleep',started_at:'2026-12-09T22:00:00Z',ended_at:'2026-12-10T06:00:00Z',source_bundle_id:'writer',source_name:'Synthetic',source_version:'1',value:null,unit:null,category:'asleep_core',mapping_version:'apple-health.v1',imported_at:'2026-12-10T09:00:00Z'}
    const rows: HealthSample[]=[base,{...base,id:'awake',category:'awake',started_at:'2026-12-09T23:00:00Z',ended_at:'2026-12-09T23:30:00Z'},{...base,id:'steps',metric:'steps',category:null,value:100,unit:'count',started_at:'2026-12-10T23:30:00Z',ended_at:'2026-12-11T00:30:00Z'}]
    client.from.mockImplementation(()=>{
      const filters:Array<(row:HealthSample)=>boolean>=[]
      const q = {
        select:()=>q, order:()=>q, range:()=>q,
        eq:(field:keyof HealthSample,value:string)=>{filters.push(row=>row[field]===value);return q},
        lt:(field:keyof HealthSample,value:string)=>{filters.push(row=>Date.parse(String(row[field]))<Date.parse(value));return q},
        gte:(field:keyof HealthSample,value:string)=>{filters.push(row=>Date.parse(String(row[field]))>=Date.parse(value));return q},
        abortSignal:async()=>{const data=rows.filter(row=>filters.every(filter=>filter(row)));return {data,count:data.length,error:null}},
      }
      return q
    })
    client.rpc.mockReturnValue({abortSignal:vi.fn().mockResolvedValue({data:true,error:null})})
    const days=await backend.loadHealthRange!('2026-12-10','2026-12-12','UTC',new AbortController().signal)
    expect(client.from).toHaveBeenCalledTimes(5)
    expect(healthDailySummary(days['2026-12-10'].samples,'sleep','writer','2026-12-10','UTC').value).toBe(7.5*3600)
    expect(healthDailySummary(days['2026-12-10'].samples,'steps','writer','2026-12-10','UTC').value).toBeNull()
    expect(healthDailySummary(days['2026-12-11'].samples,'steps','writer','2026-12-11','UTC').value).toBeNull()
  })
  it('requires a verified server identity rather than trusting a stored session', async () => {
    const { client, backend } = setup()
    client.auth.getUser.mockResolvedValue({ data: { user: null }, error: null })
    await expect(backend.load(new AbortController().signal)).rejects.toBeInstanceOf(SessionExpired)
    expect(client.rpc).not.toHaveBeenCalled()
    expect(client.from).not.toHaveBeenCalled()
  })
})
