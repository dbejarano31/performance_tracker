// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../apps/web/src/App'
import { AccessDenied, SessionExpired, type Backend } from '../apps/web/src/lib/backend'
import type { BrowserSnapshot } from '../packages/contracts/browser'

afterEach(()=>{cleanup();vi.restoreAllMocks()})
const snapshot: BrowserSnapshot = {
  profile: { user_id: 'test-owner', display_name: 'Synthetic owner', timezone: 'Europe/Brussels', preferred_unit_system: 'metric' },
  workouts: [], connections: [], truncated: false,
}
function harness(load: Backend['load'], signOut: Backend['signOut'] = async () => {}) {
  let notify = () => {}
  const backend: Backend = {
    mode: 'supabase', initialize: async () => {}, load,
    subscribe(fn) { notify = fn; return () => {} }, signIn: async () => {}, signOut,
  }
  return { backend, notify: () => notify() }
}

describe('browser session isolation', () => {
  it('discards a late response from the previous identity', async () => {
    let resolveOld!: (value: BrowserSnapshot) => void
    const pending = new Promise<BrowserSnapshot>(resolve => { resolveOld = resolve })
    const load = vi.fn<Backend['load']>().mockReturnValueOnce(pending).mockResolvedValueOnce(null)
    const test = harness(load)
    render(<App backend={test.backend}/>)
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1))
    act(test.notify)
    await screen.findByText('Welcome back')
    await act(async () => { resolveOld(snapshot) })
    expect(screen.queryByText('Synthetic owner')).toBeNull()
    expect(screen.queryByText('Your cockpit')).toBeNull()
  })
  it('clears records on revoked access and distinguishes an expired session', async () => {
    const load = vi.fn<Backend['load']>().mockResolvedValueOnce(snapshot).mockRejectedValueOnce(new AccessDenied()).mockRejectedValueOnce(new SessionExpired())
    const test = harness(load)
    render(<App backend={test.backend}/>)
    await screen.findByText('Synthetic owner')
    act(test.notify)
    await screen.findByText('Access not granted')
    expect(screen.queryByText('Synthetic owner')).toBeNull()
    act(test.notify)
    await screen.findByText('Welcome back')
    expect(screen.getByRole('alert').textContent).toContain('Your session has ended')
  })
  it('keeps records cleared if sign-out fails and later auth events arrive', async () => {
    const load = vi.fn<Backend['load']>().mockResolvedValue(snapshot)
    const test = harness(load, async () => { throw new Error('Offline') })
    render(<App backend={test.backend}/>)
    await screen.findByText('Synthetic owner')
    fireEvent.click(screen.getByRole('button', { name: /^Sign out$/ }))
    await screen.findByRole('alert')
    act(test.notify)
    await screen.findByText('Welcome back')
    expect(screen.queryByText('Synthetic owner')).toBeNull()
    expect(load).toHaveBeenCalledTimes(1)
  })
  it('does not expose individual workout names or notes in the aggregate cockpit', async () => {
    const note = '<img src=x onerror="alert(1)">'
    const payload: BrowserSnapshot = { ...snapshot, workouts: [{
      id: 'synthetic-untrusted', name: '<script>provider label</script>', notes: note,
      started_at: new Date().toISOString(), workout_exercises: [],
    }] }
    const test = harness(async () => payload)
    render(<App backend={test.backend}/>)
    await screen.findByText('Synthetic owner')
    expect(screen.queryByText(note)).toBeNull()
    expect(screen.queryByText(/provider label/)).toBeNull()
    expect(screen.getByRole('link',{name:/View history in Hevy/}).getAttribute('href')).toBe('https://hevy.com/profile')
    expect(document.querySelector('img[src="x"]')).toBeNull()
    expect(document.querySelector('script')).toBeNull()
  })

  it('rechecks access in place without resetting the date, but clears revoked data',async()=>{
    const interval=vi.spyOn(globalThis,'setInterval')
    let complete!: (value:BrowserSnapshot)=>void
    const pending=new Promise<BrowserSnapshot>(resolve=>{complete=resolve})
    const load=vi.fn<Backend['load']>().mockResolvedValueOnce(snapshot).mockReturnValueOnce(pending).mockRejectedValueOnce(new AccessDenied())
    const test=harness(load)
    render(<App backend={test.backend}/>)
    await screen.findByText('Synthetic owner')
    fireEvent.click(screen.getByRole('link',{name:/^Health$/}))
    fireEvent.click(screen.getByRole('button', {name:'Custom'}))
    const date=screen.getByLabelText('Start date (inclusive)') as HTMLInputElement
    fireEvent.change(date,{target:{value:'2026-12-01'}})
    const tick=interval.mock.calls.find(call=>call[1]===60000)![0] as ()=>void
    act(tick)
    await waitFor(()=>expect(load).toHaveBeenCalledTimes(2))
    expect(screen.getByLabelText('Start date (inclusive)')).toBe(date)
    expect(date.value).toBe('2026-12-01')
    expect(screen.queryByText('Opening your workspace…')).toBeNull()
    await act(async()=>complete({...snapshot}))
    expect(screen.getByLabelText('Start date (inclusive)')).toBe(date)
    expect(date.value).toBe('2026-12-01')
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'})
    act(()=>document.dispatchEvent(new Event('visibilitychange')))
    await screen.findByText('Access not granted')
    expect(screen.queryByLabelText('Start date (inclusive)')).toBeNull()
    expect(screen.queryByText('Synthetic owner')).toBeNull()
  })

})
