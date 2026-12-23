import { createClient } from 'npm:@supabase/supabase-js@2.114.0'
import { createHevyHandlers } from './hevy.ts'
import { createHevySyncHandler } from './hevy-sync.ts'

const env = (name: string) => {
  const value = Deno.env.get(name)
  if (!value) throw new Error('missing_function_configuration')
  return value
}
const admin = createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession:false,autoRefreshToken:false } })
const options = {
  db: admin,
  async authenticate(token: string) {
    const { data,error } = await admin.auth.getUser(token)
    return error ? null : data.user?.id ?? null
  },
  origin: env('APP_ORIGIN'), redirectUri: env('HEVY_REDIRECT_URI'),
  clientId: env('HEVY_CLIENT_ID'),clientSecret:env('HEVY_CLIENT_SECRET'),encryptionKey:env('PROVIDER_ENCRYPTION_KEY'),
  enabled: Deno.env.get('HEVY_LIVE_ENABLED') === 'true', fetch,
  scopes: env('HEVY_CONFIGURED_SCOPES').split(','),
}
export const handlers = createHevyHandlers(options)
export const syncHandler = createHevySyncHandler({
  ...options,
  async scheduledOwners(token) {
    const expected = Deno.env.get('LOCAL_HEVY_SYNC_TOKEN')
    if (!expected || token !== expected) return null
    const { data,error } = await admin.from('provider_connections').select('user_id').eq('provider','hevy').eq('connection_status','connected')
    if (error) throw new Error('database_unavailable')
    return [...new Set((data ?? []).map(row => row.user_id as string))]
  },
  defer(task) { EdgeRuntime.waitUntil(task) },
})
