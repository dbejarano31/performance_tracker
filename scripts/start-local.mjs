import { spawn } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadBootstrap, readSecrets } from './infisical.mjs'

loadBootstrap()
const root = fileURLToPath(new URL('../',import.meta.url))
let temporary
let worker
let syncTimer
async function run(args,env) {
  const child = spawn('npx',['--yes','supabase@2.116.0',...args],{cwd:root,env,stdio:'ignore'})
  await new Promise((resolve,reject) => {
    child.on('error',()=>reject(new Error('Cannot launch local Supabase CLI')))
    child.on('exit',code=>code===0 ? resolve() : reject(new Error(`Supabase ${args[0]} failed (exit ${code}); check Docker and local configuration`)))
  })
}
async function cleanup() { clearInterval(syncTimer); worker?.kill('SIGTERM'); if(temporary) await rm(temporary,{recursive:true,force:true}) }
try {
  const secrets = await readSecrets(['GCP-OAUTH-CLIENT-ID','GCP-OAUTH-CLIENT-SECRET','HEVY-CLIENT-ID','HEVY-CLIENT-SECRET'])
  console.log('Google and Hevy vault credentials available; values withheld.')
  const companionOrigin = process.env.COMPANION_ORIGIN
  if (companionOrigin) {
    const url = new URL(companionOrigin)
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.ts.net') || url.origin !== companionOrigin || url.port || url.username || url.password) throw new Error('COMPANION_ORIGIN must be an exact HTTPS tailnet origin')
  }
  const callback = (companionOrigin || 'http://127.0.0.1:54321') + '/auth/v1/callback'
  const env = {...process.env,COMPANION_BROWSER_CALLBACK:(companionOrigin || 'http://127.0.0.1:5173')+'/auth/callback',SUPABASE_AUTH_EXTERNAL_GOOGLE_REDIRECT_URI:callback,SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID:secrets['GCP-OAUTH-CLIENT-ID'],SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_SECRET:secrets['GCP-OAUTH-CLIENT-SECRET']}
  // Restart this project's database-only test stack without deleting its backup.
  await run(['stop','--workdir',root],env)
  await run(['start','--workdir',root],env)
  await run(['migration','up','--local','--workdir',root],env)
  const local = join(root,'.local'); await mkdir(local,{recursive:true,mode:0o700})
  const keyPath = join(local,'provider-encryption-key')
  try { await writeFile(keyPath,randomBytes(32).toString('base64'),{flag:'wx',mode:0o600}) } catch(error) { if(error.code!=='EEXIST') throw error }
  await chmod(keyPath,0o600)
  const key = (await readFile(keyPath,'utf8')).trim()
  if(Buffer.from(key,'base64').length!==32) throw new Error('Invalid local provider encryption key')
  temporary = await mkdtemp(join(tmpdir(),'performance-tracker-functions-'))
  const settings = {
    LOCAL_HEVY_SYNC_TOKEN:randomBytes(32).toString('hex'),
    APPLE_HEALTH_PAIRING_ENABLED:process.env.APPLE_HEALTH_PAIRING_ENABLED==='true' ? 'true' : 'false',
    APPLE_HEALTH_ENABLED:process.env.APPLE_HEALTH_ENABLED==='true' ? 'true' : 'false',
    HEVY_CLIENT_ID:secrets['HEVY-CLIENT-ID'],HEVY_CLIENT_SECRET:secrets['HEVY-CLIENT-SECRET'],
    PROVIDER_ENCRYPTION_KEY:key,APP_ORIGIN:'http://127.0.0.1:5173',
    HEVY_REDIRECT_URI:'http://127.0.0.1:54321/functions/v1/hevy-oauth-callback',
    HEVY_LIVE_ENABLED:process.env.HEVY_LIVE_ENABLED==='true' ? 'true' : 'false',
    HEVY_CONFIGURED_SCOPES:process.env.HEVY_CONFIGURED_SCOPES || 'read-workout,read-exercise',
  }
  if(Object.values(settings).some(value=>/[\r\n]/.test(value))) throw new Error('Invalid multiline runtime configuration')
  const path = join(temporary,'runtime.env')
  await writeFile(path,Object.entries(settings).map(([name,value])=>`${name}=${JSON.stringify(value)}`).join('\n')+'\n',{mode:0o600})
  console.log('Apple Health foreground sync is '+(settings.APPLE_HEALTH_ENABLED==='true'?'enabled.':'disabled.'))
  console.log('Local stack ready. Starting Hevy functions; live exchange is '+(settings.HEVY_LIVE_ENABLED==='true' ? 'enabled.' : 'disabled pending permitted-use evidence.'))
  worker = spawn('npx',['--yes','supabase@2.116.0','functions','serve','--workdir',root,'--env-file',path],{cwd:root,env,stdio:'ignore'})
  if (settings.HEVY_LIVE_ENABLED === 'true') {
    const tick = async () => {
      try {
        await fetch('http://127.0.0.1:54321/functions/v1/hevy-sync', {
          method:'POST',headers:{'X-Local-Sync-Token':settings.LOCAL_HEVY_SYNC_TOKEN},
          signal:AbortSignal.timeout(10000),
        })
      } catch { /* The next timer retries when the local function is reachable. */ }
    }
    syncTimer = setInterval(tick, 30000)
  }
  process.once('SIGINT',()=>{void cleanup().then(()=>process.exit(0))})
  process.once('SIGTERM',()=>{void cleanup().then(()=>process.exit(0))})
  await new Promise((resolve,reject)=>{
    worker.on('error',()=>reject(new Error('Cannot start local functions')))
    worker.on('exit',code=>code===0 ? resolve() : reject(new Error(`Local function process exited (${code})`)))
  })
} catch(error) { console.error(error.message); process.exitCode=1 }
finally { await cleanup() }
