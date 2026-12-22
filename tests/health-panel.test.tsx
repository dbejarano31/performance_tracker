// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { HealthPanel, HealthSourceSettings } from '../apps/web/src/HealthPanel'
import type { HealthDay, HealthDayLoader, HealthSample, HealthSnapshot } from '../packages/contracts/health-browser'
afterEach(() => { cleanup(); vi.useRealTimers() })
const sample: HealthSample = { id: 'synthetic-record', connection_id: 'synthetic-connection', metric: 'steps', source_id: 'synthetic-id', started_at: '2026-12-09T12:00:00Z', ended_at: '2026-12-09T13:00:00Z', source_bundle_id: 'test.writer', source_name: 'Synthetic watch', source_version: '1', value: 42, unit: 'count', category: null, mapping_version: 'apple-health.v1', imported_at: '2026-12-09T14:00:00Z' }
function clock() { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-09T15:00:00Z')) }
const health: HealthSnapshot = { connections: [], streams: [], samples: [sample], truncated: [] }
it('shows today and chart axes, with daily values expandable and unknown dates left as gaps', async () => {
  clock()
  const load = vi.fn<HealthDayLoader>(async day => ({ samples: day === '2026-12-09' ? [sample] : [], truncated: [] }))
  render(<HealthPanel timezone="UTC" health={health} loadDay={load} start="2026-12-08" end="2026-12-10"/>)
  await waitFor(() => expect(screen.getByLabelText('Steps today: 42')).toBeTruthy())
  const trend = screen.getByRole('group', { name: 'Steps daily trend' })
  expect(trend.querySelector('.trend-y-axis')?.textContent).toContain('42')
  expect(trend.querySelector('.trend-x-axis')?.textContent).toContain('09/12')
  const values = trend.querySelector('details')!
  expect(values.open).toBe(false)
  fireEvent.click(values.querySelector('summary')!)
  expect(values.open).toBe(true)
  expect(values.textContent).toContain('42')
  expect(trend.querySelectorAll('.missing')).toHaveLength(1)
  expect(screen.queryByRole('combobox')).toBeNull()
})
it('cancels the previous range and ignores its late responses', async () => {
  clock()
  const pending: { day: string; resolve: (day: HealthDay) => void; signal: AbortSignal }[] = []
  const load = vi.fn<HealthDayLoader>((day, _zone, signal) => new Promise(resolve => pending.push({ day, resolve, signal })))
  const { rerender } = render(<HealthPanel timezone="UTC" loadDay={load} start="2026-12-09" end="2026-12-10"/>)
  await waitFor(() => expect(pending).toHaveLength(1))
  rerender(<HealthPanel timezone="UTC" loadDay={load} start="2026-12-08" end="2026-12-10"/>)
  await waitFor(() => expect(pending).toHaveLength(3))
  expect(pending[0].signal.aborted).toBe(true)
  await act(async () => { pending[1].resolve({ samples: [sample], truncated: [] }); pending[2].resolve({ samples: [], truncated: [] }) })
  expect(screen.getByLabelText('Steps today: 42')).toBeTruthy()
  await act(async () => pending[0].resolve({ samples: [], truncated: [] }))
  expect(screen.getByLabelText('Steps today: 42')).toBeTruthy()
})
it('does not combine multiple writers and exposes source choices only in settings', () => {
  clock()
  const multiple = { ...health, samples: [sample, { ...sample, id: 'other', source_bundle_id: 'other.writer', source_name: 'Other watch', value: 100 }] }
  const { rerender } = render(<HealthPanel timezone="UTC" health={multiple} start="2026-12-09" end="2026-12-10"/>)
  expect(screen.getByLabelText('Steps today: —')).toBeTruthy()
  expect(screen.queryByRole('combobox')).toBeNull()
  rerender(<HealthPanel timezone="UTC" health={multiple} sources={{ steps: 'test.writer' }} start="2026-12-09" end="2026-12-10"/>)
  expect(screen.getByLabelText('Steps today: 42')).toBeTruthy()
  const onChange = vi.fn()
  rerender(<HealthSourceSettings health={multiple} sources={{}} onChange={onChange}/>)
  fireEvent.change(screen.getByLabelText('Steps source'), { target: { value: 'test.writer' } })
  expect(onChange).toHaveBeenCalledWith({ steps: 'test.writer' })
})
it('failed or truncated daily reads are unavailable, never partial totals', async () => {
  clock()
  const load = vi.fn<HealthDayLoader>(async day => { if (day === '2026-12-08') throw new Error('offline'); return { samples: [sample], truncated: ['steps'] } })
  render(<HealthPanel timezone="UTC" health={health} loadDay={load} start="2026-12-08" end="2026-12-10"/>)
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Some dates could not be loaded'))
  expect(screen.getByLabelText('Steps today: —')).toBeTruthy()
  expect(screen.getByRole('group', { name: 'Steps daily trend' }).querySelectorAll('.missing')).toHaveLength(2)
})
it('loads each selected writer’s latest date even outside the trend interval', async () => {
  clock()
  const older = { ...sample, id: 'older', source_bundle_id: 'other.writer', started_at: '2026-11-20T12:00:00Z', ended_at: '2026-11-20T13:00:00Z', value: 100 }
  const snapshot = { ...health, samples: [sample, older] }
  const load = vi.fn<HealthDayLoader>(async day => ({ samples: day === '2026-11-20' ? [older] : day === '2026-12-09' ? [sample] : [], truncated: [] }))
  const { rerender } = render(<HealthPanel timezone="UTC" health={snapshot} sources={{ steps: 'other.writer' }} loadDay={load} start="2026-12-08" end="2026-12-10"/>)
  await waitFor(() => expect(screen.getByLabelText('Steps 2026-11-20: 100')).toBeTruthy())
  expect(load.mock.calls.some(([day]) => day === '2026-11-20')).toBe(true)
  rerender(<HealthPanel timezone="UTC" health={snapshot} sources={{ steps: 'test.writer' }} loadDay={load} start="2026-12-08" end="2026-12-10"/>)
  await waitFor(() => expect(screen.getByLabelText('Steps today: 42')).toBeTruthy())
})
