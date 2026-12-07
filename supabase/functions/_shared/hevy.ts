// Shared handler logic runs in Deno and in deterministic Node security tests.
type Database = { rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }> }
type Binding = { user_id: string; connection_id: string; generation: number }
type Options = {
  db: Database;
  authenticate(token: string): Promise<string | null>;
  origin: string; redirectUri: string; clientId: string; clientSecret: string;
  encryptionKey: string; enabled: boolean; fetch: typeof fetch; scopes?: string[];
}
const encoder = new TextEncoder()
const cookieName = 'pt_hevy_state'
const baseHeaders = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' }
const hex = (bytes: Uint8Array) => [...bytes].map(n => n.toString(16).padStart(2, '0')).join('')
export const stateDigest = async (value: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))))
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const unb64 = (value: string) => Uint8Array.from(atob(value), c => c.charCodeAt(0))
const aad = (binding: Binding) => encoder.encode(`${binding.user_id}:${binding.connection_id}:${binding.generation}:hevy:v1`)
export async function sealTokens(value: unknown, key: string, binding: Binding): Promise<string> {
  const material = unb64(key)
  if (material.length !== 32) throw new Error('invalid_encryption_key')
  const imported = await crypto.subtle.importKey('raw', material, 'AES-GCM', false, ['encrypt'])
  const nonce = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad(binding) }, imported, encoder.encode(JSON.stringify(value)))
  return `v1.${b64(nonce)}.${b64(new Uint8Array(encrypted))}`
}
export async function openTokens(envelope: string, key: string, binding: Binding): Promise<unknown> {
  const [version, nonce, ciphertext, extra] = envelope.split('.')
  if (version !== 'v1' || extra || !nonce || !ciphertext) throw new Error('invalid_envelope')
  const imported = await crypto.subtle.importKey('raw', unb64(key), 'AES-GCM', false, ['decrypt'])
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(nonce), additionalData: aad(binding) }, imported, unb64(ciphertext))
  return JSON.parse(new TextDecoder().decode(plaintext))
}
function equalState(a: string, b: string) {
  if (a.length !== 64 || b.length !== 64) return false
  let difference = 0
  for (let i=0;i<64;i++) difference |= a.charCodeAt(i)^b.charCodeAt(i)
  return difference === 0
}
export function createHevyHandlers(options: Options) {
  const scopes=options.scopes??['read-workout','read-exercise']
  const allowed=['read-workout','read-exercise','read-routine','read-body-measurement','read-profile']
  if(!['read-workout','read-exercise'].every(s=>scopes.includes(s))||scopes.some(s=>!allowed.includes(s)))throw new Error('invalid_scope_configuration')
  const origin = new URL(options.origin).origin
  const callback = new URL(options.redirectUri)
  if (callback.pathname !== '/functions/v1/hevy-oauth-callback') throw new Error('invalid_callback_path')
  const cookie = (state: string, age: number) => `${cookieName}=${state}; Path=${callback.pathname}; Max-Age=${age}; HttpOnly; SameSite=Lax${callback.protocol === 'https:' ? '; Secure' : ''}`
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const result = await options.db.rpc(name, args)
    if (result.error) {
      const denied = typeof result.error === 'object' && 'code' in result.error && result.error.code === '42501'
      throw new Error(denied ? 'access_not_granted' : 'database_unavailable')
    }
    return result.data
  }
  const redirect = (result: string) => new Response(null, {
    status: 303, headers: { ...baseHeaders, Location: `${origin}/settings?hevy=${result}`, 'Set-Cookie': cookie('',0) },
  })
  return {
    async connect(request: Request): Promise<Response> {
      const cors = { ...baseHeaders, 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true', Vary: 'Origin' }
      const json = (error: string, status: number) => Response.json({ error }, { status, headers: cors })
      if (request.headers.get('Origin') !== origin) return json('origin_not_allowed',403)
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info' } })
      if (request.method !== 'POST') return json('method_not_allowed',405)
      const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1]
      if (!token) return json('authentication_required',401)
      try {
        const user = await options.authenticate(token)
        if (!user) return json('authentication_required',401)
        // Explicit permitted-use gate. No provider request occurs while disabled.
        if (!options.enabled) return json('provider_testing_not_enabled',503)
        const state = hex(crypto.getRandomValues(new Uint8Array(32)))
        const binding = await rpc('hevy_begin_oauth', { p_user: user, p_digest: await stateDigest(state) })
        if (!Array.isArray(binding) || binding.length !== 1) return json('access_not_granted',403)
        const authorize = new URL('https://hevy.com/oauth/authorize')
        authorize.searchParams.set('client_id',options.clientId)
        authorize.searchParams.set('redirect_uri',options.redirectUri)
        authorize.searchParams.set('state',state)
        // Scopes are selected on Hevy's app registration, not a client-controlled parameter.
        return Response.json({ authorization_url: authorize.toString() }, { headers: { ...cors, 'Set-Cookie': cookie(state,600) } })
      } catch (error) { return error instanceof Error && error.message === 'access_not_granted' ? json('access_not_granted',403) : json('connection_unavailable',503) }
    },
    async callback(request: Request): Promise<Response> {
      if (request.method !== 'GET') return new Response(null, { status: 405, headers: baseHeaders })
      if (!options.enabled) return redirect('blocked')
      const url = new URL(request.url)
      const state = url.searchParams.get('state') ?? ''
      const stored = request.headers.get('Cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(`${cookieName}=`))?.slice(cookieName.length+1) ?? ''
      if (!/^[0-9a-f]{64}$/.test(state) || !equalState(state,stored)) return redirect('invalid_state')
      let binding: Binding | undefined
      try {
        const rows = await rpc('hevy_consume_oauth',{p_digest: await stateDigest(state)})
        if (!Array.isArray(rows) || rows.length !== 1) return redirect('invalid_state')
        binding = rows[0] as Binding
        const code = url.searchParams.get('code')
        if (url.searchParams.has('error') || !code || code.length>4096) throw new Error('authorization_failed')
        const response = await options.fetch('https://hevy.com/api/token', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: options.clientId, client_secret: options.clientSecret, redirect_uri: options.redirectUri }),
          redirect: 'error', signal: AbortSignal.timeout(15000),
        })
        if (!response.ok) throw new Error('token_exchange_failed')
        // Never log a provider response or store incidental profile fields.
        const tokens = await response.json()
        if (typeof tokens.access_token !== 'string' || !tokens.access_token || typeof tokens.refresh_token !== 'string' || !tokens.refresh_token || typeof tokens.user_id !== 'string' || !tokens.user_id || !Number.isInteger(tokens.expires_in) || tokens.expires_in<=0 || tokens.expires_in>604800 || tokens.token_type?.toLowerCase() !== 'bearer') throw new Error('invalid_token_response')
        const ciphertext = await sealTokens({ access_token: tokens.access_token, refresh_token: tokens.refresh_token, user_id: tokens.user_id },options.encryptionKey,binding)
        const saved = await rpc('hevy_finish_oauth', { p_user:binding.user_id,p_connection:binding.connection_id,p_generation:binding.generation,p_subject:tokens.user_id,p_ciphertext:ciphertext,p_expires:new Date(Date.now()+tokens.expires_in*1000).toISOString(),p_scopes:options.scopes??['read-workout','read-exercise'] })
        return redirect(saved === true ? 'connected' : 'invalid_state')
      } catch {
        if (binding) { try { await rpc('hevy_fail_oauth',{p_user:binding.user_id,p_connection:binding.connection_id,p_generation:binding.generation}) } catch { /* No sensitive telemetry. */ } }
        return redirect('failed')
      }
    },
  }
}
