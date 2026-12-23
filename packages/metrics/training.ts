import type { Workout, SetRecord } from '../contracts/browser.ts'

export const METRIC_VERSION = 'training-v1'
export type MetricOptions = { includeWarmups?: boolean; exerciseId?: string }
export type Exclusions = { warmup: number; unknownSetType: number; unsupportedLoad: number; missingReps: number; missingLoad: number; invalidValue: number }
export type Volume = {
  kgReps: number | null; eligibleSets: number; excludedSets: number; excluded: Exclusions;
  byExercise: { id: string; name: string; kgReps: number | null; eligibleSets: number; excludedSets: number }[];
}
const valid = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0
const unique = (workouts: Workout[]) => [...new Map(workouts.map(w => [w.id, w])).values()]

// Reusing formatters avoids creating one for every sample in a long health range.
const dayFormatters = new Map<string, Intl.DateTimeFormat>()
export function localDay(instant: string, timezone: string): string {
  let formatter = dayFormatters.get(timezone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
    if (dayFormatters.size >= 8) dayFormatters.clear()
    dayFormatters.set(timezone, formatter)
  }
  const parts = formatter.formatToParts(new Date(instant))
  const get = (type: string) => parts.find(part => part.type === type)!.value
  return `${get('year')}-${get('month')}-${get('day')}`
}
export const shiftDay = (day: string, days: number) => new Date(Date.parse(day + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10)
const monday = (day: string) => shiftDay(day, -((new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7))

// Elapsed session time includes rests; it is not time under tension or active time.
export function workoutDurationSeconds(workout: Workout): number | null {
  if (workout.ended_at != null) {
    const duration = (Date.parse(workout.ended_at) - Date.parse(workout.started_at)) / 1000
    return valid(duration) ? duration : null
  }
  return valid(workout.duration_seconds) ? workout.duration_seconds : null
}

export function recordedExternalLoadKg(set: SetRecord, exercise: Workout['workout_exercises'][number]): number | null | undefined {
  if (set.load_semantics === 'external') return set.external_load_kg ?? set.source_load_kg ?? null
  if (set.load_semantics !== 'unknown') return undefined
  // Hevy's weight-and-repetitions template is the only initial source mapping.
  // Bodyweight/assisted/weighted-bodyweight and unknown templates are excluded.
  if (exercise.exercise_catalog?.provider_type === 'weight_reps') return set.source_load_kg ?? null
  return undefined
}
export function workoutVolume(workout: Workout, options: MetricOptions = {}): Volume {
  let total = 0, eligibleSets = 0
  const excluded: Exclusions = { warmup: 0, unknownSetType: 0, unsupportedLoad: 0, missingReps: 0, missingLoad: 0, invalidValue: 0 }
  const groups = new Map<string, Volume['byExercise'][number]>()
  for (const exercise of workout.workout_exercises) {
    if (options.exerciseId && exercise.catalog_id !== options.exerciseId) continue
    let group = groups.get(exercise.catalog_id)
    if (!group) { group = { id: exercise.catalog_id, name: exercise.name, kgReps: null, eligibleSets: 0, excludedSets: 0 }; groups.set(exercise.catalog_id, group) }
    for (const set of exercise.workout_sets) {
      let reason: keyof Exclusions | undefined
      const weight = recordedExternalLoadKg(set, exercise)
      if (set.source_type === 'warmup' && !options.includeWarmups) reason = 'warmup'
      else if (!['normal', 'failure', 'dropset', 'warmup'].includes(set.source_type)) reason = 'unknownSetType'
      else if (weight === undefined) reason = 'unsupportedLoad'
      else if (set.repetitions == null) reason = 'missingReps'
      else if (weight === null) reason = 'missingLoad'
      else if (!valid(set.repetitions) || !Number.isInteger(set.repetitions) || !valid(weight) || !Number.isFinite(weight * set.repetitions) || !Number.isFinite(total + weight * set.repetitions)) reason = 'invalidValue'
      if (reason) { excluded[reason]++; group.excludedSets++; continue }
      const contribution = weight! * set.repetitions!
      total += contribution; eligibleSets++; group.eligibleSets++
      group.kgReps = (group.kgReps ?? 0) + contribution
    }
  }
  return { kgReps: eligibleSets ? total : null, eligibleSets, excludedSets: Object.values(excluded).reduce((a,b) => a+b, 0), excluded, byExercise: [...groups.values()] }
}

export function trainingSummary(workouts: Workout[], options: MetricOptions = {}) {
  const records = unique(workouts)
  const sets = records.flatMap(w => w.workout_exercises.filter(e => !options.exerciseId || e.catalog_id === options.exerciseId).flatMap(e => e.workout_sets))
  const volume = records.map(w => workoutVolume(w, options))
  const durations = records.map(workoutDurationSeconds)
  const eligibleSets = volume.reduce((sum,v) => sum + v.eligibleSets, 0)
  const excludedSets = volume.reduce((sum,v) => sum + v.excludedSets, 0)
  const knownDurations = durations.filter((seconds): seconds is number => seconds !== null)
  return {
    metricVersion: METRIC_VERSION, volumeUnit: 'kg × reps', durationUnit: 'seconds',
    workoutIds: records.map(w => w.id), workoutCount: records.length,
    // Logged classifications are independent of load/repetition availability.
    loggedWorkingSets: sets.filter(s => ['normal', 'failure', 'dropset'].includes(s.source_type)).length,
    warmupSets: sets.filter(s => s.source_type === 'warmup').length,
    unknownTypeSets: sets.filter(s => !['normal', 'failure', 'dropset', 'warmup'].includes(s.source_type)).length,
    volumeKgReps: eligibleSets ? volume.reduce((sum,v) => sum + (v.kgReps ?? 0), 0) : null,
    eligibleSets, excludedSets,
    durationSeconds: knownDurations.length ? knownDurations.reduce((a,b) => a+b, 0) : null,
    knownDurations: knownDurations.length, missingDurations: records.length - knownDurations.length,
    includeWarmups: !!options.includeWarmups,
  }
}
export type DateBucket = { date: string; start: string; end: string; partialPeriod: boolean; workoutCount: number; durationSeconds: number | null; volumeKgReps: number | null; workoutIds: string[] }
export function dateBuckets(workouts: Workout[], start: string, end: string, timezone: string, granularity: 'day' | 'week', options: MetricOptions = {}): DateBucket[] {
  const dateIsValid = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s + 'T12:00:00Z')) && new Date(s + 'T12:00:00Z').toISOString().slice(0,10) === s
  if (!dateIsValid(start) || !dateIsValid(end) || start >= end || Date.parse(end)-Date.parse(start)>366*86400000) return []
  const groups = new Map<string, Workout[]>()
  for (const workout of unique(workouts)) {
    const day = localDay(workout.started_at, timezone)
    if (day < start || day >= end) continue
    const key = granularity === 'day' ? day : monday(day)
    const group = groups.get(key) ?? []; group.push(workout); groups.set(key, group)
  }
  const result: DateBucket[] = []
  const step = granularity === 'day' ? 1 : 7
  for (let date = granularity === 'day' ? start : monday(start); date < end; date = shiftDay(date, step)) {
    const next = shiftDay(date, step)
    const records = groups.get(date) ?? []
    const summary = trainingSummary(records, options)
    result.push({ date, start: date < start ? start : date, end: next > end ? end : next, partialPeriod: date < start || next > end, workoutCount: records.length, durationSeconds: summary.durationSeconds, volumeKgReps: summary.volumeKgReps, workoutIds: summary.workoutIds })
  }
  return result
}
