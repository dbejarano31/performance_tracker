import { describe, expect, it } from 'vitest'

import { buildAuthCallbackUrl, safeNextPath } from '../apps/web/src/lib/auth-routing'

describe('OAuth callback routing', () => {
  it('builds a local callback URL on the application origin', () => {
    expect(buildAuthCallbackUrl('http://localhost:5173')).toBe(
      'http://localhost:5173/auth/callback',
    )
  })

  it('keeps a relative post-login path', () => {
    expect(safeNextPath('/dashboard')).toBe('/dashboard')
  })

  it('rejects an external post-login URL', () => {
    expect(safeNextPath('https://attacker.example')).toBe('/')
  })
})

describe('hostile callback paths', () => {
  it.each(['//attacker.example', '/\\attacker.example', '/\n/attacker.example', '/auth/callback?code=secret'])('rejects %s', path => {
    expect(safeNextPath(path)).toBe('/')
  })
  it('retains a bounded local query and fragment', () => {
    expect(safeNextPath('/workouts?exercise=press#details')).toBe('/workouts?exercise=press#details')
  })
})
