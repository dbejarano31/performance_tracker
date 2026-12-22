import {describe,expect,it} from 'vitest'
import type {Workout,SetRecord} from '../packages/contracts/browser'
import {dateBuckets,localDay,trainingSummary,workoutDurationSeconds,workoutVolume} from '../packages/metrics/training'
const set=(source_type='normal',repetitions:number|null=10,external_load_kg:number|null=20):SetRecord=>({source_position:0,source_type,repetitions,external_load_kg,load_semantics:'external'})
function workout(sets:SetRecord[]=[set()]):Workout{return {id:'synthetic-workout',name:'Synthetic session',started_at:'2026-03-29T00:30:00Z',ended_at:'2026-03-29T02:30:00Z',notes:null,workout_exercises:[{id:'synthetic-instance',catalog_id:'synthetic-template',source_position:0,name:'Synthetic press',workout_sets:sets.map((s,i)=>({...s,source_position:i}))}]}}
describe('versioned volume definitions',()=>{
 it('counts logged classifications independently of available load/reps, deduplicating workouts and respecting exercise selection',()=>{
  const w=workout([set('normal',null),set('failure',8,null),{...set('dropset'),load_semantics:'bodyweight'},set('warmup'),set('future_type')])
  w.workout_exercises.push({...w.workout_exercises[0],id:'second-instance',catalog_id:'second-template',workout_sets:[set('normal')]})
  expect(trainingSummary([w,w])).toMatchObject({loggedWorkingSets:4,warmupSets:1,unknownTypeSets:1})
  expect(trainingSummary([w],{exerciseId:'synthetic-template',includeWarmups:true})).toMatchObject({loggedWorkingSets:3,warmupSets:1,unknownTypeSets:1})
  expect(trainingSummary([])).toMatchObject({loggedWorkingSets:0,warmupSets:0,unknownTypeSets:0})
 })
 it('counts normal, failure and dropset rows with a separate warmup selection',()=>{
  const w=workout([set('warmup',10,10),set('normal',8,20),set('failure',6,22),set('dropset',12,12),set('future_type',10,100)])
  expect(workoutVolume(w)).toMatchObject({kgReps:436,eligibleSets:3,excludedSets:2,excluded:{warmup:1,unknownSetType:1}})
  expect(workoutVolume(w,{includeWarmups:true})).toMatchObject({kgReps:536,eligibleSets:4,excludedSets:1})
 })
 it('uses explicit weight/reps metadata for previously unclassified imported sets',()=>{
  const w=workout([{...set(),external_load_kg:null,source_load_kg:12.5,load_semantics:'unknown'}])
  w.workout_exercises[0].exercise_catalog={provider_type:'weight_reps',load_semantics:'unknown'}
  expect(workoutVolume(w).kgReps).toBe(125)
 })
 it.each(['bodyweight_reps','bodyweight_assisted_reps','bodyweight_weighted_reps','duration','unrecognized_type'])('does not invent volume for %s',type=>{
  const w=workout([{...set(),external_load_kg:null,source_load_kg:100,load_semantics:'unknown'}])
  w.workout_exercises[0].exercise_catalog={provider_type:type,load_semantics:'unknown'}
  expect(workoutVolume(w)).toMatchObject({kgReps:null,eligibleSets:0,excludedSets:1,excluded:{unsupportedLoad:1}})
 })
 it.each(['bodyweight','assisted','unknown'])('excludes %s load semantics without metadata',load_semantics=>{
  expect(workoutVolume(workout([{...set(),load_semantics}])).kgReps).toBeNull()
 })
 it('does not turn absent reps or load into zero, while preserving recorded zeros',()=>{
  const result=workoutVolume(workout([set('normal',null),set('normal',10,null),set('normal',10,0),set('normal',0,20)]))
  expect(result).toMatchObject({kgReps:0,eligibleSets:2,excludedSets:2,excluded:{missingReps:1,missingLoad:1}})
  expect(workoutVolume(workout([set('normal',null)])).kgReps).toBeNull()
 })
 it('excludes invalid numeric inputs and overflow instead of emitting a false total',()=>{
  const result=workoutVolume(workout([set('normal',-1),set('normal',1.5),set('normal',10,NaN),set('normal',10,Infinity),set('normal',10,1e308)]))
  expect(result).toMatchObject({kgReps:null,eligibleSets:0,excludedSets:5,excluded:{invalidValue:5}})
 })
 it('keeps canonical exercise identities distinct even if labels match',()=>{
  const w=workout();w.workout_exercises.push({...w.workout_exercises[0],id:'another-instance',catalog_id:'another-template'})
  expect(workoutVolume(w).byExercise).toHaveLength(2)
  expect(workoutVolume(w,{exerciseId:'another-template'}).kgReps).toBe(200)
  expect(workoutVolume(w,{exerciseId:'missing'}).kgReps).toBeNull()
 })
})
describe('session durations and calendar frequency',()=>{
 it('measures elapsed instants across spring DST, including rest time',()=>{
  expect(workoutDurationSeconds(workout())).toBe(7200)
 })
 it('measures elapsed instants across autumn DST',()=>{
  const w={...workout(),started_at:'2026-10-25T00:30:00Z',ended_at:'2026-10-25T02:30:00Z'}
  expect(workoutDurationSeconds(w)).toBe(7200)
 })
 it('keeps missing and invalid duration distinct from a recorded zero',()=>{
  expect(workoutDurationSeconds({...workout(),ended_at:null})).toBeNull()
  expect(workoutDurationSeconds({...workout(),ended_at:null,duration_seconds:125})).toBe(125)
  expect(workoutDurationSeconds({...workout(),ended_at:null,duration_seconds:0})).toBe(0)
  expect(workoutDurationSeconds({...workout(),ended_at:'invalid'})).toBeNull()
  expect(workoutDurationSeconds({...workout(),ended_at:'2026-03-28T00:30:00Z'})).toBeNull()
 })
 it('uses inclusive/exclusive local dates rather than UTC day labels',()=>{
  const a={...workout(),id:'a',started_at:'2026-03-28T23:30:00Z'}
  const b={...workout(),id:'b',started_at:'2026-03-29T22:30:00Z'}
  const c={...workout(),id:'c',started_at:'2026-03-29T21:59:59Z'}
  expect(localDay(a.started_at,'Europe/Brussels')).toBe('2026-03-29')
  const buckets=dateBuckets([a,b,c],'2026-03-29','2026-03-30','Europe/Brussels','day')
  expect(buckets).toHaveLength(1)
  expect(buckets[0]).toMatchObject({date:'2026-03-29',workoutCount:2,workoutIds:['a','c']})
 })
 it('starts weeks on local Monday and marks clipped periods',()=>{
  const buckets=dateBuckets([workout()],'2026-03-27','2026-04-04','Europe/Brussels','week')
  expect(buckets.map(b=>b.date)).toEqual(['2026-03-23','2026-03-30'])
  expect(buckets.map(b=>b.partialPeriod)).toEqual([true,true])
  expect(buckets[0]).toMatchObject({start:'2026-03-27',end:'2026-03-30',workoutCount:1})
 })
 it('deduplicates evidence IDs and includes dated empty buckets without inventing volume',()=>{
  const summary=trainingSummary([workout(),workout()])
  expect(summary).toMatchObject({metricVersion:'training-v1',volumeUnit:'kg × reps',workoutCount:1,workoutIds:['synthetic-workout'],volumeKgReps:200,durationSeconds:7200})
  const empty=dateBuckets([],'2026-03-29','2026-03-31','Europe/Brussels','day')
  expect(empty.map(b=>b.workoutCount)).toEqual([0,0])
  expect(empty.every(b=>b.volumeKgReps===null&&b.durationSeconds===null)).toBe(true)
 })
 it('rejects invalid/unbounded calendar intervals',()=>{
  expect(dateBuckets([],'2026-02-30','2026-03-05','Europe/Brussels','day')).toEqual([])
  expect(dateBuckets([],'2026-03-31','2026-03-29','Europe/Brussels','day')).toEqual([])
  expect(dateBuckets([],'2024-01-01','2026-03-29','Europe/Brussels','day')).toEqual([])
 })
})
