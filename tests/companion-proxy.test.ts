import { describe, expect, it } from 'vitest'
// @ts-expect-error Local Node-only script is outside the browser TypeScript project.
import { allowedCompanionRequest } from '../scripts/companion-proxy.mjs'

describe('private companion login proxy route boundary', () => {
  it('allows only the native login and profile activation routes', () => {
    expect(allowedCompanionRequest('GET', '/auth/v1/authorize?provider=google')).toBe(true)
    expect(allowedCompanionRequest('GET', '/auth/v1/callback?code=synthetic')).toBe(true)
    expect(allowedCompanionRequest('POST', '/auth/v1/token?grant_type=pkce')).toBe(true)
    expect(allowedCompanionRequest('POST', '/rest/v1/rpc/activate_profile')).toBe(true)
    expect(allowedCompanionRequest('POST', '/functions/v1/apple-health/pair')).toBe(true)
    expect(allowedCompanionRequest('POST', '/functions/v1/apple-health/disconnect')).toBe(true)
    expect(allowedCompanionRequest('GET', '/functions/v1/apple-health/pair')).toBe(false)
    expect(allowedCompanionRequest('POST', '/functions/v1/apple-health/batch')).toBe(true)
    expect(allowedCompanionRequest('GET', '/rest/v1/apple_health_samples?select=id')).toBe(true)
    expect(allowedCompanionRequest('POST', '/rest/v1/apple_health_samples')).toBe(false)
  })
  it('rejects admin, database, health, arbitrary RPCs and path bypasses', () => {
    for (const path of ['/auth/v1/admin/users', '/functions/v1/hevy-sync', '/pg/query', '/rest/v1/rpc/arbitrary', '/auth/v1/../admin/users', '/auth/v1/%63allback', '//auth/v1/user', '/auth/v1/user/extra']) {
      for (const method of ['GET', 'POST', 'PUT', 'DELETE']) expect(allowedCompanionRequest(method, path)).toBe(false)
    }
    expect(allowedCompanionRequest('DELETE', '/auth/v1/user')).toBe(false)
  })
})
