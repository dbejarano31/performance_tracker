import { loadEnvFile } from 'node:process'
import { fileURLToPath } from 'node:url'

export function loadBootstrap() {
  try { loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url))) }
  catch (error) { if (error.code !== 'ENOENT') throw new Error('Cannot read local bootstrap configuration') }
}
export async function readSecrets(names) {
  const base = new URL(process.env.INFISICAL_API_URL || 'https://app.infisical.com')
  if (base.protocol !== 'https:' || base.username || base.password) throw new Error('Infisical requires a trusted HTTPS origin')
  const clientId = process.env.INFISICAL_CLIENT_ID
  const clientSecret = process.env.INFISICAL_CLIENT_SECRET
  const projectId = process.env.INFISICAL_PROJECT_ID
  if (!clientId || !clientSecret || !projectId) throw new Error('Missing Infisical bootstrap configuration')
  const request = async (path, options) => {
    let response
    try { response = await fetch(new URL(path, base), { ...options, redirect: 'error', signal: AbortSignal.timeout(15000) }) }
    catch { throw new Error('Infisical connection failed') }
    if (!response.ok) throw new Error(`Infisical request failed (HTTP ${response.status})`)
    try { return await response.json() } catch { throw new Error('Invalid Infisical response') }
  }
  const login = await request('/api/v1/auth/universal-auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId, clientSecret }),
  })
  if (typeof login.accessToken !== 'string') throw new Error('Infisical login returned no token')
  const result = {}
  for (const name of names) {
    const params = new URLSearchParams({ projectId, environment: process.env.INFISICAL_ENVIRONMENT || 'dev', secretPath: process.env.INFISICAL_SECRET_PATH || '/', viewSecretValue: 'true', expandSecretReferences: 'true', includeImports: 'true' })
    const data = await request(`/api/v4/secrets/${encodeURIComponent(name)}?${params}`, { headers: { Authorization: `Bearer ${login.accessToken}` } })
    if (typeof data.secret?.secretValue !== 'string' || !data.secret.secretValue) throw new Error(`Missing value for ${name}`)
    result[name] = data.secret.secretValue
  }
  return result
}
