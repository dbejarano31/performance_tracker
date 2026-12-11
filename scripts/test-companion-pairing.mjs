// Real local Auth/Edge/tailnet checks with a disposable invented identity. No health reads/uploads.
import { execFileSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { loadBootstrap } from './infisical.mjs'
loadBootstrap()
const local='http://127.0.0.1:54321', origin=process.env.COMPANION_ORIGIN
let admin, id, email, stage='configuration'
try {
  const url=new URL(origin)
  if(url.protocol!=='https:' || !url.hostname.endsWith('.ts.net'))throw new Error()
  const status=JSON.parse(execFileSync('npx',['--yes','supabase@2.116.0','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}))
  admin=createClient(local,status.SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(15000)})}})
  const client=createClient(local,status.ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(15000)})}})
  email=`pairing-${randomBytes(8).toString('hex')}@example.test`
  const password=randomBytes(32).toString('base64')
  const created=await admin.auth.admin.createUser({email,password,email_confirm:true})
  if(created.error||!created.data.user)throw new Error()
  id=created.data.user.id
  const login=await client.auth.signInWithPassword({email,password})
  if(login.error||!login.data.session)throw new Error()
  let token=login.data.session.access_token
  const post=async(action,body,auth=token,base=origin)=>fetch(`${base}/functions/v1/apple-health/${action}`,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{'content-type':'application/json',apikey:status.ANON_KEY,...(auth?{authorization:`Bearer ${auth}`}:{})},body:JSON.stringify(body)})
  const device=randomUUID()
  stage='anonymous-rejection';if((await post('pair',{device_id:device},null)).status!==401)throw new Error()
  stage='uninvited-rejection';if((await post('pair',{device_id:device})).status!==403)throw new Error()
  if((await admin.from('authorized_emails').insert({email,active:true})).error)throw new Error()
  if((await client.rpc('activate_profile')).error)throw new Error()
  stage='owner-injection-rejection';if((await post('pair',{device_id:device,user_id:id})).status!==400)throw new Error()
  stage='pairing'
  const paired=await post('pair',{device_id:device}), first=await paired.json()
  if(paired.status!==200||first.schema_version!=='apple-health.v1'||first.data.device_id!==device||first.data.generation!==1||!/^[a-f0-9]{64}$/.test(first.data.device_token))throw new Error()
  const cutoff=Date.parse(first.data.backfill_start_at)
  if(Math.abs(Date.now()-cutoff-90*86400000)>60000)throw new Error()
  stage='replacement'
  const next=await post('pair',{device_id:randomUUID()}),second=await next.json()
  if(next.status!==200||second.data.generation!==2||second.data.backfill_start_at!==first.data.backfill_start_at||second.data.device_token===first.data.device_token)throw new Error()
  stage='upload-gates'
  if(process.env.APPLE_HEALTH_ENABLED==='true') {
    if((await post('batch',{})).status!==400)throw new Error()
    stage='synthetic-batch'
    const source=randomUUID(), batchId=randomUUID(), checkpoint=randomUUID()
    const observed=new Date(Date.now()-86400000);observed.setUTCHours(12,0,0,0)
    const timestamp=observed.toISOString().replace(/\.\d{3}Z$/,'Z')
    const batch={schema_version:'apple-health.v1',device_id:second.data.device_id,generation:2,batch_id:batchId,metric:'steps',sequence:1,previous_checkpoint:null,checkpoint,changes:[{operation:'upsert',source_id:source,started_at:timestamp,ended_at:timestamp,source:{bundle_id:'test.synthetic-pairing',name:'Synthetic runtime writer',version:'1'},value:1234,unit:'count',category:null}]}
    const proof=second.data.device_token
    const upload=async payload=>fetch(`${origin}/functions/v1/apple-health/batch`,{method:'POST',headers:{authorization:`Bearer ${token}`,apikey:status.ANON_KEY,'content-type':'application/json','x-health-device-token':proof},body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)})
    const firstUpload=await upload(batch),ack=await firstUpload.json()
    if(firstUpload.status!==200||ack.data.batch_id!==batchId||ack.data.sequence!==1)throw new Error()
    stage='private-pagination-headers'
    const counted=await fetch(`${origin}/rest/v1/apple_health_samples?select=id&source_id=eq.${source}`,{headers:{authorization:`Bearer ${token}`,apikey:status.ANON_KEY,prefer:'count=exact',range:'0-0'},signal:AbortSignal.timeout(15000)})
    if(counted.status!==200||counted.headers.get('content-range')!=='0-0/1')throw new Error()
    await counted.body?.cancel()
    stage='lost-ack-replay'
    const replay=await upload(batch),replayed=await replay.json()
    if(replay.status!==200||replayed.data.replayed!==true)throw new Error()
    const visible=await client.from('apple_health_samples').select('id,value').eq('source_id',source)
    if(visible.error||visible.data.length!==1||visible.data[0].value!==1234)throw new Error()
    stage='missing-device-proof'
    if((await post('batch',batch)).status!==401)throw new Error()
    stage='synthetic-overnight-sleep'
    const wake=new Date(timestamp);wake.setUTCHours(6,0,0,0)
    const start=new Date(wake.getTime()-8*3600000)
    const sleepSource={bundle_id:'test.synthetic-pairing',name:'Synthetic runtime writer',version:'1'}
    const sleepBatch={...batch,metric:'sleep',batch_id:randomUUID(),checkpoint:randomUUID(),changes:[
      {operation:'upsert',source_id:randomUUID(),started_at:start.toISOString(),ended_at:wake.toISOString(),source:sleepSource,value:null,unit:null,category:'asleep_core'},
      {operation:'upsert',source_id:randomUUID(),started_at:new Date(start.getTime()+30*60000).toISOString(),ended_at:new Date(start.getTime()+45*60000).toISOString(),source:sleepSource,value:null,unit:null,category:'awake'},
    ]}
    if((await upload(sleepBatch)).status!==200)throw new Error()
    if(process.argv.includes('--browser')) {
      stage='private-browser'
      const {chromium,expect}=await import('@playwright/test')
      const browser=await chromium.launch({channel:'chrome'})
      try {
        const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
        await context.addInitScript(({key,session})=>localStorage.setItem(key,JSON.stringify(session)),{key:`sb-${new URL(origin).hostname.split('.')[0]}-auth-token`,session:login.data.session})
        const page=await context.newPage()
        await page.goto(origin+'/health')
        await expect(page.getByRole('heading',{name:'Your health, recorded.'})).toBeVisible()
        const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(timestamp))
        const day=['year','month','day'].map(type=>parts.find(p=>p.type===type).value).join('-')
        await page.getByLabel('Health date').fill(day)
        await expect(page.locator('.health-steps .health-value')).toContainText('1,234')
        await expect(page.locator('.health-sleep .health-value')).toContainText('7h 45m')
        await page.getByLabel('Color theme').selectOption('dark')
        if(!await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))throw new Error()
        await page.getByRole('button',{name:'Sign out',exact:true}).click()
        await expect(page.locator('.health-value')).toHaveCount(0)
        await context.close()
      } finally {await browser.close()}
    }
    // Browser sign-out revokes this synthetic session; obtain a fresh one for cleanup checks.
    if(process.argv.includes('--browser')) {
      const renewed=await client.auth.signInWithPassword({email,password})
      if(renewed.error||!renewed.data.session)throw new Error()
      token=renewed.data.session.access_token
    }
    stage='explicit-delete'
    const deletion={...batch,batch_id:randomUUID(),sequence:2,previous_checkpoint:checkpoint,checkpoint:randomUUID(),changes:[{operation:'delete',source_id:source}]}
    if((await upload(deletion)).status!==200)throw new Error()
    const removed=await client.from('apple_health_samples').select('id').eq('source_id',source)
    if(removed.error||removed.data.length)throw new Error()
  } else if((await post('batch',{})).status!==404||(await post('batch',{},token,local)).status!==503)throw new Error()
  stage='revoked-enrollment'
  if((await admin.from('authorized_emails').update({active:false}).eq('email',email)).error)throw new Error()
  if((await post('pair',{device_id:device})).status!==403)throw new Error()
  if((await admin.from('authorized_emails').update({active:true}).eq('email',email)).error)throw new Error()
  stage='disconnect';if((await post('disconnect',{})).status!==200)throw new Error()
  const connection=await admin.from('apple_health_connections').select('connected').eq('user_id',id).single()
  if(connection.error||connection.data.connected!==false)throw new Error()
  console.log('Synthetic HTTPS pairing passed: anonymous/noninvited/revoked access rejected, owner injection rejected, token rotation and fixed 90-day cutoff verified, disconnect verified.' + (process.env.APPLE_HEALTH_ENABLED==='true' ? ' Synthetic upload, exact replay, read-only browser projection and explicit deletion verified.' : ' Uploads remain blocked.'))
} catch { console.error(`Synthetic pairing check failed at ${stage}. No credential or response values printed.`);process.exitCode=1 }
finally {
  if(admin&&id&&(await admin.auth.admin.deleteUser(id)).error){console.error('Synthetic identity cleanup failed.');process.exitCode=1}
  if(admin&&email&&(await admin.from('authorized_emails').delete().eq('email',email)).error){console.error('Synthetic invitation cleanup failed.');process.exitCode=1}
}
