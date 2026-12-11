import {describe,it,expect,vi} from 'vitest'
import sharedFixture from '../packages/contracts/apple-health/synthetic-batch.json'
import {parseHealthBatch,HEALTH_BODY_LIMIT,type HealthBatch} from '../packages/contracts/apple-health'
import {createAppleHealthHandler} from '../supabase/functions/_shared/apple-health'
const id='11111111-1111-4111-8111-111111111111'
export const healthFixture=():HealthBatch=>({schema_version:'apple-health.v1',device_id:id,generation:1,batch_id:id,metric:'steps',sequence:1,previous_checkpoint:null,checkpoint:id,changes:[{operation:'upsert',source_id:id,started_at:'2026-12-01T10:00:00Z',ended_at:'2026-12-01T10:01:00Z',source:{bundle_id:'test.synthetic',name:'Synthetic source',version:'1'},value:20,unit:'count',category:null}]})
describe('Apple Health upload contract',()=>{
 it('accepts the same synthetic wire fixture consumed by the native tests',()=>expect(parseHealthBatch(sharedFixture)).toEqual(sharedFixture))
 it('preserves recorded zero and accepts an empty checkpoint batch without claiming coverage',()=>{
  const b=healthFixture(); if(b.changes[0].operation==='upsert')b.changes[0].value=0
  expect(parseHealthBatch(b)).toEqual(b); expect(parseHealthBatch({...b,changes:[]})).toBeTruthy()
 })
 it.each(['user_id','notes','token'])('rejects undeclared %s fields',field=>expect(()=>parseHealthBatch({...healthFixture(),[field]:id})).toThrow('invalid_health_batch'))
 it('rejects duplicate source IDs, invalid calendar dates, units and missing values',()=>{
  const b=healthFixture(), c=b.changes[0]
  expect(()=>parseHealthBatch({...b,changes:[c,c]})).toThrow()
  for(const patch of [{started_at:'2026-02-30T10:00:00Z'},{unit:'kg'},{value:null},{value:-1},{value:1.5},{ended_at:'2026-11-30T10:00:00Z'}])expect(()=>parseHealthBatch({...b,changes:[{...c,...patch}]})).toThrow()
 })
 it('requires explicit sleep stages and positive intervals, never infers resting HR',()=>{
  const b=healthFixture(), c=b.changes[0]
  expect(parseHealthBatch({...b,metric:'sleep',changes:[{...c,value:null,unit:null,category:'asleep_core'}]})).toBeTruthy()
  expect(()=>parseHealthBatch({...b,metric:'sleep',changes:[{...c,value:20,unit:'count',category:null}]})).toThrow()
  expect(()=>parseHealthBatch({...b,metric:'resting_heart_rate',changes:[{...c,value:0,unit:'bpm'}]})).toThrow()
 })
 it('limits each batch and rejects extra deletion fields',()=>{
  const b=healthFixture()
  expect(()=>parseHealthBatch({...b,changes:Array(101).fill(b.changes[0])})).toThrow()
  expect(()=>parseHealthBatch({...b,changes:[{operation:'delete',source_id:id,value:20}]})).toThrow()
 })
})
describe('native ingestion HTTP interface',()=>{
 const setup=(enabled=true,pairingEnabled=false)=>{
  const rpc=vi.fn().mockResolvedValue({data:{generation:1},error:null})
  const authenticate=vi.fn().mockResolvedValue('server-derived-owner')
  return {rpc,authenticate,handler:createAppleHealthHandler({db:{rpc},authenticate,enabled,pairingEnabled})}
 }
 const request=(action:string,body:unknown,headers:Record<string,string>={})=>new Request('https://test/functions/v1/apple-health/'+action,{method:'POST',headers:{authorization:'Bearer synthetic-session','content-type':'application/json',...headers},body:JSON.stringify(body)})
 it('is closed by default and rejects missing identity before database access',async()=>{
  const s=setup(false);expect((await s.handler(request('pair',{device_id:id}))).status).toBe(503);expect(s.rpc).not.toHaveBeenCalled()
  const t=setup();t.authenticate.mockResolvedValue(null)
  expect((await t.handler(request('pair',{device_id:id}))).status).toBe(401);expect(t.rpc).not.toHaveBeenCalled()
 })
 it('permits pairing and revocation without enabling uploads',async()=>{
  const s=setup(false,true)
  expect((await s.handler(request('pair',{device_id:id}))).status).toBe(200)
  expect((await s.handler(request('disconnect',{}))).status).toBe(200)
  s.rpc.mockClear()
  expect((await s.handler(request('batch',healthFixture(),{'x-health-device-token':'a'.repeat(64)}))).status).toBe(503)
  expect(s.rpc).not.toHaveBeenCalled()
  s.authenticate.mockResolvedValue(null)
  expect((await s.handler(request('pair',{device_id:id}))).status).toBe(401)
 })
 it('returns a reveal-once random device secret, stores only its digest, and derives ownership',async()=>{
  const s=setup(),r=await s.handler(request('pair',{device_id:id})),body=await r.json()
  expect(r.status).toBe(200);expect(body.data.device_token).toMatch(/^[a-f0-9]{64}$/)
  expect(s.rpc.mock.calls[0][1].p_user).toBe('server-derived-owner')
  expect(s.rpc.mock.calls[0][1].p_digest).not.toBe(body.data.device_token)
  expect(r.headers.get('cache-control')).toBe('no-store')
 })
 it('requires device proof for uploads and validates before calling the database',async()=>{
  const s=setup()
  expect((await s.handler(request('batch',healthFixture()))).status).toBe(401)
  expect((await s.handler(request('batch',{...healthFixture(),user_id:id},{'x-health-device-token':'a'.repeat(64)}))).status).toBe(400)
  expect(s.rpc).not.toHaveBeenCalled()
  expect((await s.handler(request('batch',healthFixture(),{'x-health-device-token':'a'.repeat(64)}))).status).toBe(200)
 })
 it('bounds actual bytes, hides database errors and separates checkpoints from auth failures',async()=>{
  const s=setup()
  expect((await s.handler(request('pair',{padding:'x'.repeat(HEALTH_BODY_LIMIT)}))).status).toBe(413)
  for(const [code,status] of [['42501',403],['40001',409],['XX000',503]] as const){
   s.rpc.mockResolvedValue({data:null,error:{code,message:'sensitive synthetic detail'}})
   const r=await s.handler(request('disconnect',{}));expect(r.status).toBe(status);expect(await r.text()).not.toContain('sensitive')
  }
 })
 it('does not expose agent-style or arbitrary mutation routes',async()=>{
  const s=setup();expect((await s.handler(request('query',{}))).status).toBe(404);expect(s.rpc).not.toHaveBeenCalled()
 })
})
