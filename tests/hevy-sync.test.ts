import {describe,it,expect,vi} from 'vitest'
import {createHevySyncHandler,eligibleWorkout,normalizeWorkout} from '../supabase/functions/_shared/hevy-sync'
import {sealTokens} from '../supabase/functions/_shared/hevy'
const key=btoa(String.fromCharCode(...new Uint8Array(32).fill(3)))
const base={user_id:'owner',connection_id:'connection',generation:1,lease_id:'lease',page:1,cutoff:'2026-09-01T10:00:00Z',subject:'subject',known_ids:[] as string[]}
const workout=(id='synthetic')=>({id,title:'Synthetic workout',description:null,start_time:'2026-09-01T10:00:00Z',end_time:'2026-09-01T10:30:00Z',exercises:[{index:0,title:'Synthetic exercise',exercise_template_id:'template',notes:null,sets:[{index:0,type:'future_type',weight_kg:0,reps:null,distance_meters:null,duration_seconds:null,rpe:null}]}]})
async function setup(expired=false, scheduledOwners?: (token:string)=>Promise<string[]|null>){
 const encrypted=await sealTokens({access_token:'synthetic-access',refresh_token:'synthetic-refresh',user_id:'subject'},key,base)
 const rpc=vi.fn(async(name:string,_args:Record<string,unknown>):Promise<{data:unknown;error:unknown}>=>({data:name==='hevy_claim_sync'?{...base,status:'claimed',ciphertext:encrypted,expires_at:new Date(Date.now()+(expired?-1:3600000)).toISOString()}:name==='hevy_pending_templates'?[]:true,error:null}))
 const provider=vi.fn<typeof fetch>(async(input)=>String(input).includes('exercise_templates')?Response.json({id:'template',type:'weight_reps'}):Response.json({page:1,page_count:1,workouts:[workout()]}))
 const pending:Promise<void>[]=[]
 const handler=createHevySyncHandler({db:{rpc},authenticate:async token=>token==='valid'?'owner':null,origin:'http://127.0.0.1:5173',enabled:true,clientId:'client',clientSecret:'secret',encryptionKey:key,fetch:provider,scheduledOwners,defer:p=>{pending.push(p)}})
 const run=()=>handler(new Request('http://127.0.0.1:54321/functions/v1/hevy-sync',{method:'POST',headers:{Origin:'http://127.0.0.1:5173',Authorization:'Bearer valid'}}))
 return{rpc,provider,run,pending,handler}
}
describe('local Hevy import',()=>{
 it('requires the private scheduler token and claims only server-selected owners',async()=>{
  const t=await setup(false,async token=>token==='synthetic-scheduler'?['owner']:null)
  const request=(token:string)=>new Request('http://127.0.0.1:54321/functions/v1/hevy-sync',{method:'POST',headers:{'X-Local-Sync-Token':token},body:JSON.stringify({owner:'other'})})
  expect((await t.handler(request('invalid'))).status).toBe(403)
  expect(t.rpc).not.toHaveBeenCalled()
  expect((await t.handler(request('synthetic-scheduler'))).status).toBe(202)
  await Promise.all(t.pending)
  expect(t.rpc.mock.calls[0]).toEqual(['hevy_claim_sync',{p_user:'owner'}])
 })
 it('includes exact cutoff, excludes older records, and tracks corrected known records',()=>{
  const w=workout();expect(eligibleWorkout(w,base.cutoff,new Set())).toBe(true)
  w.start_time='2026-09-01T09:59:59Z';expect(eligibleWorkout(w,base.cutoff,new Set())).toBe(false)
  expect(eligibleWorkout(w,base.cutoff,new Set(['synthetic']))).toBe(true)
 })
 it('preserves missing reps, zero load, unknown set types and explicit units',()=>{
  const result=normalizeWorkout(workout(),new Map())
  expect(result.exercises[0].sets[0]).toMatchObject({reps:null,load_kg:0,type:'future_type'})
  expect(result.exercises[0].provider_type).toBeNull()
 })
 it('rejects invalid numbers and duplicate source positions instead of guessing',()=>{
  const w=workout();w.exercises[0].sets[0].reps=1.5 as unknown as null
  expect(()=>normalizeWorkout(w,new Map())).toThrow('unsupported_schema')
  w.exercises[0].sets[0].reps=null;w.exercises[0].sets.push({...w.exercises[0].sets[0]})
  expect(()=>normalizeWorkout(w,new Map())).toThrow('unsupported_schema')
 })
 it('returns promptly and commits one normalized page without exposing records',async()=>{
  const t=await setup();const result=await t.run();expect(result.status).toBe(202)
  expect(await result.json()).toEqual({status:'queued'});await Promise.all(t.pending)
  const commit=t.rpc.mock.calls.find(([n])=>n==='hevy_commit_page')![1]
  expect(commit).toMatchObject({p_page:1,p_complete:true,p_user:'owner'})
  expect(t.provider.mock.calls.every(([url])=>/\/v1\/(workouts|exercise_templates)/.test(String(url)))).toBe(true)
 })
 it('recovers missing catalog types before committing the next page, within the lookup budget',async()=>{
  const t=await setup()
  const original=t.rpc.getMockImplementation()!
  t.rpc.mockImplementation(async(name,args)=>name==='hevy_pending_templates'?{data:['older-template'],error:null}:original(name,args))
  const originalProvider=t.provider.getMockImplementation()!
  t.provider.mockImplementation(async(input,init)=>String(input).endsWith('/older-template')?Response.json({id:'older-template',type:'weight_reps'}):originalProvider(input,init))
  await t.run();await Promise.all(t.pending)
  const lookups=t.rpc.mock.calls.find(([name])=>name==='hevy_apply_template_lookups')![1]
  expect(lookups).toMatchObject({p_user:'owner',p_connection:'connection',p_lease:'lease',p_lookups:[{id:'older-template',type:'weight_reps'},{id:'template',type:'weight_reps'}]})
  expect(t.rpc.mock.calls.some(([name])=>name==='hevy_commit_page')).toBe(true)
 })
 it('does not rotate tokens concurrently when the lease is busy',async()=>{
  const t=await setup(true);t.rpc.mockResolvedValue({data:{status:'busy'},error:null})
  expect(await(await t.run()).json()).toEqual({status:'busy'});expect(t.provider).not.toHaveBeenCalled()
 })
 it('persists rotated tokens before using the new access token',async()=>{
  const t=await setup(true)
  const original=t.provider.getMockImplementation()!
  t.provider.mockImplementation(async(input,init)=>String(input)==='https://hevy.com/api/token'?Response.json({access_token:'new-access',refresh_token:'new-refresh',expires_in:3600}):original(input,init))
  await t.run();await Promise.all(t.pending)
  const names=t.rpc.mock.calls.map(([n])=>n)
  expect(names.indexOf('hevy_mark_refresh')).toBeLessThan(names.indexOf('hevy_save_refresh'))
  expect(names.indexOf('hevy_save_refresh')).toBeLessThan(names.indexOf('hevy_commit_page'))
  expect(JSON.stringify(t.rpc.mock.calls.find(([n])=>n==='hevy_save_refresh')![1])).not.toContain('new-refresh')
 })
 it('does not retry an uncertain refresh or treat network failure as deletion',async()=>{
  const t=await setup(true);t.provider.mockRejectedValue(new Error('network'))
  await t.run();await Promise.all(t.pending)
  expect(t.rpc.mock.calls.find(([n])=>n==='hevy_fail_sync')![1]).toMatchObject({p_code:'refresh_uncertain',p_purge:false,p_reconnect:true})
  expect(t.provider).toHaveBeenCalledTimes(1)
 })
 it('purges only on definite authorization rejection',async()=>{
  const t=await setup(true);t.provider.mockResolvedValue(Response.json({error:'invalid_grant'},{status:400}))
  await t.run();await Promise.all(t.pending)
  expect(t.rpc.mock.calls.find(([n])=>n==='hevy_fail_sync')![1]).toMatchObject({p_code:'authorization_ended',p_purge:true,p_reconnect:true})
 })
 it('does not erase stored history on an ambiguous access-token rejection',async()=>{
  const t=await setup();t.provider.mockResolvedValue(new Response(null,{status:401}))
  await t.run();await Promise.all(t.pending)
  expect(t.rpc.mock.calls.find(([n])=>n==='hevy_fail_sync')![1]).toMatchObject({p_purge:false,p_reconnect:true})
 })
 it('retains existing data and checkpoints when a provider page fails',async()=>{
  const t=await setup();t.provider.mockResolvedValue(new Response(null,{status:503}))
  await t.run();await Promise.all(t.pending)
  expect(t.rpc.mock.calls.some(([n])=>n==='hevy_commit_page')).toBe(false)
  expect(t.rpc.mock.calls.find(([n])=>n==='hevy_fail_sync')![1]).toMatchObject({p_purge:false,p_code:'provider_unavailable'})
 })
 it('backs off on rate limiting without advancing coverage',async()=>{
  const t=await setup();t.provider.mockResolvedValue(new Response(null,{status:429,headers:{'Retry-After':'120'}}))
  await t.run();await Promise.all(t.pending)
  expect(t.rpc.mock.calls.find(([n])=>n==='hevy_fail_sync')![1]).toMatchObject({p_code:'rate_limited',p_retry:120,p_purge:false})
 })
})
