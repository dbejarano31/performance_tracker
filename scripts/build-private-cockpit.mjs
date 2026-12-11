// Build static assets for the existing private tailnet route; never deploys publicly.
import { spawnSync } from 'node:child_process'
import { loadBootstrap } from './infisical.mjs'
loadBootstrap()
try {
  const origin=new URL(process.env.COMPANION_ORIGIN)
  if(origin.protocol!=='https:'||!origin.hostname.endsWith('.ts.net')||origin.origin!==process.env.COMPANION_ORIGIN)throw new Error()
  const key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if(!key||JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role!=='anon')throw new Error()
  const result=spawnSync('npx',['vite','build','--outDir','.local/cockpit-build'],{stdio:'inherit',env:{...process.env,VITE_DATA_MODE:'supabase',VITE_SUPABASE_URL:origin.origin,VITE_SUPABASE_PUBLISHABLE_KEY:key}})
  if(result.status!==0)throw new Error()
  console.log('Private cockpit assets built. Public URL/key only; no health records embedded.')
} catch {console.error('Private cockpit build failed; check the ignored local public configuration.');process.exitCode=1}
