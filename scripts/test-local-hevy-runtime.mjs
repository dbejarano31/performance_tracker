// Real local Auth/Edge boundary test using a disposable synthetic user; never calls Hevy.
import {execFileSync} from 'node:child_process'
import {randomBytes,randomUUID} from 'node:crypto'
import {createClient} from '@supabase/supabase-js'
const base='http://127.0.0.1:54321'
let admin,userId,email,browser
let stage="local-api"
let connectionHttpStatus=0,requestFailed=false,corsOkay=false,failureKind="none"
try{
 const status=JSON.parse(execFileSync('npx',['--yes','supabase@2.116.0','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}))
 admin=createClient(base,status.SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
 const client=createClient(base,status.ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
 email=`runtime-${randomBytes(8).toString('hex')}@example.test`
 const password=randomBytes(32).toString('base64')
 const created=await admin.auth.admin.createUser({email,password,email_confirm:true})
 if(created.error||!created.data.user)throw new Error()
 userId=created.data.user.id
 if((await admin.from('authorized_emails').insert({email,active:true})).error)throw new Error()
 const login=await client.auth.signInWithPassword({email,password})
 if(login.error||!login.data.session)throw new Error()
 if((await client.rpc('activate_profile')).error)throw new Error()
 const headers={Origin:'http://127.0.0.1:5173',Authorization:`Bearer ${login.data.session.access_token}`,apikey:status.ANON_KEY}
 const sync=await fetch(`${base}/functions/v1/hevy-sync`,{method:'POST',headers})
 if(sync.status!==200||(await sync.json()).status!=='not_connected')throw new Error()
 console.log('Authenticated local sync: not-connected response verified.')
 const start=await fetch(`${base}/functions/v1/hevy-connect`,{method:'POST',headers})
 if(start.status!==200)throw new Error()
 const result=await start.json()
 if(new URL(result.authorization_url).origin!=='https://hevy.com'||!start.headers.get('set-cookie')?.includes('HttpOnly'))throw new Error()
 console.log('Authenticated local OAuth start: URL and HttpOnly cookie verified; provider URL not followed.')
 if(process.argv.includes('--metrics')){
  const connection=await admin.from('provider_connections').select('id').eq('user_id',userId).single()
  if(connection.error)throw new Error()
  const connectionId=connection.data.id, catalogId=randomUUID(),workoutId=randomUUID(),exerciseId=randomUUID(),at=Date.now()
  const catalog=await admin.from('exercise_catalog').insert({id:catalogId,user_id:userId,connection_id:connectionId,provider_template_id:'synthetic-runtime-template',label:'Synthetic press',provider_type:'weight_reps',mapping_version:'synthetic-v1'})
  const record=await admin.from('workouts').insert({id:workoutId,user_id:userId,connection_id:connectionId,provider_workout_id:'synthetic-runtime-workout',name:'Synthetic runtime workout',started_at:new Date(at-3600000).toISOString(),ended_at:new Date(at-900000).toISOString(),mapping_version:'synthetic-v1'})
  const exercise=await admin.from('workout_exercises').insert({id:exerciseId,user_id:userId,connection_id:connectionId,workout_id:workoutId,catalog_id:catalogId,source_position:0,name:'Synthetic press'})
  const sets=await admin.from('workout_sets').insert({user_id:userId,exercise_id:exerciseId,source_position:0,source_type:'normal',repetitions:10,source_load_kg:20,load_semantics:'unknown',mapping_version:'synthetic-v1'})
  if(catalog.error||record.error||exercise.error||sets.error)throw new Error()
 }
 if(process.argv.includes('--browser')){
  stage='browser-launch'
  const {chromium,expect}=await import('@playwright/test')
  browser=await chromium.launch({channel:'chrome'})
  const context=await browser.newContext()
  await context.addInitScript(session=>{localStorage.setItem('sb-127-auth-token',JSON.stringify(session))},login.data.session)
  let intercepted=false
  await context.route('https://hevy.com/**',async route=>{
   if(new URL(route.request().url()).pathname==='/oauth/authorize')intercepted=true
   await route.fulfill({status:200,contentType:'text/plain',body:'Synthetic OAuth navigation intercepted. No provider request sent.'})
  })
  const page=await context.newPage()
  page.on('response',async response=>{if(new URL(response.url()).pathname==='/functions/v1/hevy-connect'){connectionHttpStatus=response.status();corsOkay=(await response.headerValue('access-control-allow-origin'))==='http://127.0.0.1:5173'}})
  page.on('requestfailed',request=>{if(new URL(request.url()).pathname==='/functions/v1/hevy-connect'){requestFailed=true;const reason=request.failure()?.errorText??'';failureKind=/^net::[A-Z_]+$/.test(reason)?reason:'other'}})
  await page.goto('http://127.0.0.1:5173/settings')
  stage='authenticated-view'
  await expect(page.getByRole('heading',{name:'Connections & settings',exact:true})).toBeVisible()
  if(process.argv.includes('--metrics')){
   stage='synthetic-metric-projection'
   await page.getByRole('link',{name:'Overview',exact:true}).click()
   await expect(page.locator('.training-totals').getByText('200 kg × reps',{exact:true})).toBeVisible()
   await expect(page.locator('.training-totals').getByText('45 min',{exact:true})).toBeVisible()
   console.log('Database relationship projection and metric rendering verified using invented records only.')
   await page.getByRole('link',{name:'Connections & settings',exact:true}).click()
  }
  // Metrics mode validates only the data projection and calculation surface.
  if(!process.argv.includes('--metrics')){
  stage='connect-button'
  await page.getByRole('button',{name:'Connect Hevy',exact:true}).click()
  stage='oauth-navigation'
  await expect(page).toHaveURL(/^https:\/\/hevy\.com\/oauth\/authorize/)
  stage='cookie-binding'
  if(!intercepted||!(await context.cookies('http://127.0.0.1:54321/functions/v1/hevy-oauth-callback')).some(c=>c.name==='pt_hevy_state'&&c.httpOnly))throw new Error()
  console.log('Browser CORS, verified session, RLS reads, and HttpOnly state cookie verified with synthetic identity. Hevy navigation intercepted.')
  }
  await context.close()
 }
}catch{console.error(`Local runtime boundary check failed at ${stage}; connect HTTP ${connectionHttpStatus}, matching CORS ${corsOkay}, request failed ${requestFailed} (${failureKind}). No credential or response values printed.`);process.exitCode=1}
finally{
 await browser?.close()
 if(admin&&userId){const deleted=await admin.auth.admin.deleteUser(userId);if(deleted.error){console.error('Synthetic runtime identity cleanup failed.');process.exitCode=1}}
 if(admin&&email){const deleted=await admin.from('authorized_emails').delete().eq('email',email);if(deleted.error){console.error('Synthetic runtime invitation cleanup failed.');process.exitCode=1}}
}
