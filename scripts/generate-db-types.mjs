import {execFileSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../',import.meta.url))
try{
 const types=execFileSync('npx',['--yes','supabase@2.116.0','gen','types','typescript','--local','--schema','public'],{
  cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],
  env:{...process.env,COMPANION_BROWSER_CALLBACK:'http://127.0.0.1:5173/auth/callback',SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID:process.env.SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID||'test-client-id',SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_SECRET:process.env.SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_SECRET||'test-client-secret'},
 })
 writeFileSync(new URL('../packages/contracts/database.generated.ts',import.meta.url),'// Generated from local public schema; no row data.\n'+types)
 console.log('Generated public database types; no record data read or printed.')
}catch{console.error('Local database type generation failed.');process.exitCode=1}
