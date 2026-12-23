import { openTokens,sealTokens } from './hevy.ts'
type Binding={user_id:string;connection_id:string;generation:number;lease_id:string;page:number;cutoff:string;ciphertext:string;expires_at:string;subject:string;known_ids:string[]}
type Db={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:unknown}>}
type Options={db:Db;authenticate(token:string):Promise<string|null>;origin:string;enabled:boolean;clientId:string;clientSecret:string;encryptionKey:string;fetch:typeof fetch;defer(task:Promise<void>):void; scheduledOwners?(token:string):Promise<string[]|null>}
type Obj=Record<string,unknown>
export class ProviderFailure extends Error {
 constructor(public code='provider_unavailable',public purge=false,public reconnect=false,public retry=10){super(code)}
}
const bad=()=>{throw new ProviderFailure('unsupported_schema')}
const object=(v:unknown):Obj=>v && typeof v==='object' && !Array.isArray(v)?v as Obj:bad()
const string=(v:unknown,max=10000):string=>typeof v==='string' && v.length>0 && v.length<=max?v:bad()
const note=(v:unknown)=>v===null||v===undefined?null:typeof v==='string'&&v.length<=20000?v:bad()
const number=(v:unknown,integer=false,signed=false):number|null=>v===null||v===undefined?null:typeof v==='number'&&Number.isFinite(v)&&(signed||v>=0)&&(!integer||Number.isInteger(v))?v:bad()
const instant=(v:unknown):string=>{const s=string(v,80);if(!/(Z|[+-]\d\d:\d\d)$/.test(s)||!Number.isFinite(Date.parse(s)))return bad();return s}
const array=(v:unknown,max:number):unknown[]=>Array.isArray(v)&&v.length<=max?v:bad()
const position=(v:unknown)=>{const n=number(v,true);return n===null?bad():n}
export function eligibleWorkout(v:unknown,cutoff:string,known:Set<string>):boolean {
 const w=object(v);return Date.parse(instant(w.start_time))>=Date.parse(cutoff)||known.has(string(w.id,200))
}
export function normalizeWorkout(v:unknown,metadata:Map<string,Obj>) {
 const w=object(v);const start=instant(w.start_time);const end=w.end_time==null?null:instant(w.end_time)
 if(end&&Date.parse(end)<Date.parse(start))return bad()
 const positions=new Set<number>()
 const exercises=array(w.exercises,200).map(value=>{
  const e=object(value);const id=string(e.exercise_template_id,200);const index=position(e.index)
  if(positions.has(index))return bad();positions.add(index)
  const setPositions=new Set<number>()
  return {source_id:id,name:string(e.title,500),notes:note(e.notes),position:index,provider_type:metadata.get(id)?.type??null,
   sets:array(e.sets,500).map(value=>{const s=object(value);const index=position(s.index);if(setPositions.has(index))return bad();setPositions.add(index)
    return {position:index,type:string(s.type,100),reps:number(s.reps,true),load_kg:number(s.weight_kg,false,true),duration_seconds:number(s.duration_seconds),distance_meters:number(s.distance_meters),rpe:number(s.rpe)}
   })}
 })
 return {source_id:string(w.id,200),name:string(w.title,500),notes:note(w.description),started_at:start,ended_at:end,updated_at:w.updated_at==null?null:instant(w.updated_at),exercises}
}
export function createHevySyncHandler(options:Options) {
 const headers={'Access-Control-Allow-Origin':new URL(options.origin).origin,'Access-Control-Allow-Credentials':'true','Cache-Control':'no-store','Referrer-Policy':'no-referrer',Vary:'Origin'}
 const rpc=async(name:string,args:Record<string,unknown>)=>{const r=await options.db.rpc(name,args);if(r.error){const denied=typeof r.error==='object'&&'code' in r.error&&r.error.code==='42501';throw new Error(denied?'access_not_granted':'database_unavailable')};return r.data}
 async function processPage(b:Binding) {
  const args={p_user:b.user_id,p_connection:b.connection_id,p_generation:b.generation,p_lease:b.lease_id}
  let refreshing=false
  try {
   const tokens=object(await openTokens(b.ciphertext,options.encryptionKey,b))
   let access=string(tokens.access_token,20000)
   if(tokens.user_id!==b.subject)throw new ProviderFailure('authorization_ended',true,true)
   const read=async(url:string,accessToken:string)=>{
    const response=await options.fetch(url,{headers:{Authorization:`Bearer ${accessToken}`},redirect:'error',signal:AbortSignal.timeout(10000)})
    // An expired access token or scope denial alone does not prove a revoked grant.
    if(response.status===401||response.status===403)throw new ProviderFailure('refresh_uncertain',false,true)
    if(response.status===429)throw new ProviderFailure('rate_limited',false,false,Math.max(10,Math.min(86400,Number(response.headers.get('Retry-After'))||60)))
    if(response.status===404)return null
    if(!response.ok)throw new ProviderFailure()
    const text=await response.text();if(text.length>2000000)throw new ProviderFailure('unsupported_schema')
    try{return JSON.parse(text)}catch{return bad()}
   }
   if(Date.parse(b.expires_at)<Date.now()+60000) {
    if(await rpc('hevy_mark_refresh',args)!==true)return
    refreshing=true
    const r=await options.fetch('https://hevy.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:string(tokens.refresh_token,20000),client_id:options.clientId,client_secret:options.clientSecret}),redirect:'error',signal:AbortSignal.timeout(15000)})
    if(!r.ok){
     const body=await r.json().catch(()=>({}))
     if(body.error==='invalid_grant')throw new ProviderFailure('authorization_ended',true,true)
     throw new ProviderFailure('refresh_uncertain',false,true)
    }
    const rotated=object(await r.json());access=string(rotated.access_token,20000)
    const refresh=string(rotated.refresh_token,20000);const expires=number(rotated.expires_in,true)
    if(!expires||expires>604800||(rotated.user_id!==undefined&&rotated.user_id!==b.subject))throw new ProviderFailure('refresh_uncertain',false,true)
    const encrypted=await sealTokens({access_token:access,refresh_token:refresh,user_id:b.subject},options.encryptionKey,b)
    if(await rpc('hevy_save_refresh',{...args,p_ciphertext:encrypted,p_expires:new Date(Date.now()+expires*1000).toISOString()})!==true)return
    refreshing=false
   }
   const page=object(await read(`https://api.hevyapp.com/v1/workouts?page=${b.page}&pageSize=10`,access))
   if(page.page!==b.page||!Number.isInteger(page.page_count)||Number(page.page_count)<0||Number(page.page_count)>100000)bad()
   const records=array(page.workouts,10).filter(w=>eligibleWorkout(w,b.cutoff,new Set(b.known_ids)))
   const metadata=new Map<string,Obj>()
   const missing = array(await rpc('hevy_pending_templates',args),10).map(id=>string(id,200))
   const pageIds = records.flatMap(w=>array(object(w).exercises,200).map(e=>string(object(e).exercise_template_id,200)))
   const ids=[...new Set([...missing,...pageIds])].slice(0,10)
   // Only documented workout/exercise reads. No routines, profile, body data or media.
   for(let i=0;i<ids.length;i+=3)await Promise.all(ids.slice(i,i+3).map(async id=>{
    const value=await read(`https://api.hevyapp.com/v1/exercise_templates/${encodeURIComponent(id)}`,access)
    if(value!==null){const t=object(value);if(t.id!==id||typeof t.type!=='string')bad();metadata.set(id,{type:t.type})}
   }))
   if (ids.length && await rpc('hevy_apply_template_lookups',{...args,p_lookups:ids.map(id=>({id,type:metadata.get(id)?.type??null}))})!==true)return
   const workouts=records.map(w=>normalizeWorkout(w,metadata))
   await rpc('hevy_commit_page',{...args,p_page:b.page,p_complete:b.page>=Number(page.page_count),p_workouts:workouts})
  }catch(error){
   const failure=refreshing?new ProviderFailure('refresh_uncertain',false,true):error instanceof ProviderFailure?error:new ProviderFailure()
   // A definite authorization rejection remains definitive even during refresh.
   const actual=error instanceof ProviderFailure&&error.purge?error:failure
   try{await rpc('hevy_fail_sync',{...args,p_code:actual.code,p_purge:actual.purge,p_reconnect:actual.reconnect,p_retry:actual.retry})}catch{/* No health payload/error logging. */}
  }
 }
 return async(request:Request)=>{
  const json=(data:unknown,status:number)=>Response.json(data,{status,headers})
  const scheduler = request.headers.get('X-Local-Sync-Token')
  if (scheduler) {
   if (request.method !== 'POST' || !options.enabled || !options.scheduledOwners) return json({error:'access_not_granted'},403)
   try {
    const owners = await options.scheduledOwners(scheduler)
    if (!owners) return json({error:'access_not_granted'},403)
    options.defer((async () => {
     for (const owner of owners) {
      try {
       const claim = object(await rpc('hevy_claim_sync',{p_user:owner}))
       if (claim.status === 'claimed') await processPage(claim as unknown as Binding)
      } catch { /* owner revoked or worker unavailable; next check retries */ }
     }
    })())
    return json({status:'queued'},202)
   } catch { return json({error:'import_unavailable'},503) }
  }
  if(request.headers.get('Origin')!==new URL(options.origin).origin)return json({error:'origin_not_allowed'},403)
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'authorization, apikey, content-type'}})
  if(request.method!=='POST')return json({error:'method_not_allowed'},405)
  const token=request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1]
  if(!token)return json({error:'authentication_required'},401)
  try{
   const user=await options.authenticate(token)
   if(!user)return json({error:'authentication_required'},401)
   if(!options.enabled)return json({error:'provider_testing_not_enabled'},503)
   const claim=object(await rpc('hevy_claim_sync',{p_user:user}))
   if(claim.status!=='claimed')return json({status:claim.status},claim.status==='rate_limited'?429:200)
   options.defer(processPage(claim as unknown as Binding))
   return json({status:'queued'},202)
  }catch(error){return error instanceof Error&&error.message==='access_not_granted'?json({error:'access_not_granted'},403):json({error:'import_unavailable'},503)}
 }
}
