// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { AccessDenied, createSupabaseBackend, SessionExpired } from '../apps/web/src/lib/backend'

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
afterEach(() => { history.replaceState(null, '', '/'); sessionStorage.clear() })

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
  it('requires a verified server identity rather than trusting a stored session', async () => {
    const { client, backend } = setup()
    client.auth.getUser.mockResolvedValue({ data: { user: null }, error: null })
    await expect(backend.load(new AbortController().signal)).rejects.toBeInstanceOf(SessionExpired)
    expect(client.rpc).not.toHaveBeenCalled()
    expect(client.from).not.toHaveBeenCalled()
  })
})
