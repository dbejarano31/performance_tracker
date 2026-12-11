import { localDay } from '../../../../packages/metrics/training'
import type { BrowserSnapshot, Workout } from '../../../../packages/contracts/browser'
import type { HealthSample } from '../../../../packages/contracts/health-browser'
import { AccessDenied, type Backend, type FixtureState } from './backend'

function snapshot(owner: 'one' | 'two', state: FixtureState): BrowserSnapshot {
  const now = new Date()
  const ago = (days: number, minutes = 0) => new Date(now.getTime() - days * 86400000 - minutes * 60000).toISOString()
  const sessionTime = new Date(localDay(now.toISOString(), 'Europe/Brussels')+'T12:00:00Z')
  const sessionAgo = (days: number) => new Date(sessionTime.getTime() - days * 86400000).toISOString()
  const workouts: Workout[] = Array.from({ length: owner === 'one' ? 8 : 5 }, (_, i) => ({
    id: `demo-${owner}-workout-${i + 1}`, name: i % 2 ? 'Lower body' : owner === 'one' ? 'Upper body' : 'Full body',
    started_at: sessionAgo(i * 3 + 1), ended_at: i === 3 ? null : new Date(Date.parse(sessionAgo(i * 3 + 1)) + (40 + i * 3) * 60000).toISOString(), notes: i === 0 ? 'Synthetic example. Source notes are displayed as plain text.' : null,
    workout_exercises: [{
      id: `demo-${owner}-exercise-${i}`, catalog_id: `demo-${owner}-press`, name: 'Dumbbell press', source_position: 0,
      workout_sets: [
        { source_position: 0, source_type: 'warmup', repetitions: 12, external_load_kg: 10, load_semantics: 'external' },
        { source_position: 1, source_type: 'normal', repetitions: 8 + i % 3, external_load_kg: owner === 'one' ? 22 : 14, load_semantics: 'external' },
        { source_position: 2, source_type: 'normal', repetitions: i === 0 ? null : 8, external_load_kg: owner === 'one' ? 22 : 14, load_semantics: 'external' },
      ],
    }, {
      id: `demo-${owner}-bodyweight-${i}`, catalog_id: `demo-${owner}-pullup`, name: 'Pull-up', source_position: 1,
      workout_sets: [{ source_position: 0, source_type: 'normal', repetitions: 5, external_load_kg: null, load_semantics: 'bodyweight' }],
    }],
  }))
  return {
    profile: { user_id: `demo-${owner}`, display_name: owner === 'one' ? 'Alex' : 'Sam', timezone: 'Europe/Brussels', preferred_unit_system: 'metric' },
    health: {
      connections: state==='empty'?[]:[{id:`demo-${owner}-health`,connected:true,backfill_start_at:ago(90)}],
      streams: (['sleep','steps','active_energy','resting_heart_rate'] as const).map(metric=>({connection_id:`demo-${owner}-health`,metric,last_acknowledged_at:ago(0,5),is_partial:true})),
      truncated: [],
      samples: state==='empty'?[]:Array.from({length:7},(_,i)=>(['sleep','steps','active_energy','resting_heart_rate'] as const).map(metric=>({
        id:`demo-${owner}-${metric}-${i}`,connection_id:`demo-${owner}-health`,metric,source_id:`demo-${metric}-${i}`,
        started_at:metric==='sleep'?new Date(Date.parse(sessionAgo(i+1))-13*3600000).toISOString():sessionAgo(i+1),
        ended_at:metric==='sleep'?new Date(Date.parse(sessionAgo(i+1))-5*3600000).toISOString():new Date(Date.parse(sessionAgo(i+1))+3600000).toISOString(),
        source_bundle_id:'test.synthetic-watch',source_name:'Synthetic watch',source_version:'1',
        value:metric==='sleep'?null:metric==='steps'?3200+i*100:metric==='active_energy'?210+i*10:55+i,
        unit:metric==='sleep'?null:metric==='steps'?'count':metric==='active_energy'?'kcal':'bpm',category:metric==='sleep'?'asleep_core':null,
        mapping_version:'apple-health.v1',imported_at:ago(0,5),
      } as HealthSample))).flat(),
    },
    workouts: state === 'empty' ? [] : workouts,
    connections: [{
      id: `demo-${owner}-hevy`, provider: 'hevy', connection_status: state === 'reconnect' ? 'needs_reconnect' : 'connected',
      backfill_start_at: ago(90), backfill_complete: state !== 'partial', is_partial: state === 'partial',
      last_attempt_at: ago(0, 2), last_successful_sync_at: ago(0, state === 'stale' ? 95 : 4),
      last_successful_reconciliation_at: ago(1), last_error_code: state === 'stale' ? 'provider_unavailable' : null,
    }], truncated: false,
  }
}

export function createFixtureBackend(): Backend {
  let owner: 'one' | 'two' | null = null
  let state: FixtureState = 'ready'
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach(fn => fn())
  return {
    mode: 'fixtures',
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn) } },
    async initialize() {},
    async load(signal) {
      // Capture the request's identity so the UI's cancellation is exercised on switches.
      const requestedOwner = owner
      const requestedState = state
      await new Promise(resolve => setTimeout(resolve, 120))
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
      if (!requestedOwner) return null
      if (requestedState === 'denied') throw new AccessDenied()
      if (requestedState === 'error') throw new Error('Synthetic failure')
      return snapshot(requestedOwner, requestedState)
    },
    async signIn() {},
    async signOut() { owner = null; notify() },
    preview(nextOwner, nextState) { owner = nextOwner; state = nextState; notify() },
  }
}
