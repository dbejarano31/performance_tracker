// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { HealthPanel } from '../apps/web/src/HealthPanel'
import type { HealthDay, HealthDayLoader, HealthSample } from '../packages/contracts/health-browser'
afterEach(cleanup)
it('cancels the previous date and cannot render its late response',async()=>{
  const pending:((day:HealthDay)=>void)[]=[],signals:AbortSignal[]=[]
  const load=vi.fn<HealthDayLoader>((_day,_zone,signal)=>{signals.push(signal);return new Promise(resolve=>pending.push(resolve))})
  render(<HealthPanel timezone="UTC" loadDay={load}/>)
  await waitFor(()=>expect(load).toHaveBeenCalledTimes(1))
  fireEvent.change(screen.getByLabelText('Health date'),{target:{value:'2026-12-09'}})
  await waitFor(()=>expect(load).toHaveBeenCalledTimes(2))
  expect(signals[0].aborted).toBe(true)
  const sample:HealthSample={id:'synthetic-record',connection_id:'synthetic-connection',metric:'steps',source_id:'synthetic-id',started_at:'2026-12-09T12:00:00Z',ended_at:'2026-12-09T13:00:00Z',source_bundle_id:'test.writer',source_name:'Synthetic watch',source_version:'1',value:42,unit:'count',category:null,mapping_version:'apple-health.v1',imported_at:'2026-12-09T14:00:00Z'}
  await act(async()=>pending[1]({samples:[sample],truncated:[]}))
  expect(screen.getByText('42').textContent).toContain('42')
  await act(async()=>pending[0]({samples:[],truncated:[]}))
  expect(screen.getByText('42').textContent).toContain('42')
})
