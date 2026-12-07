// Configure this explicitly authorized local-only test. Never print CLI status/secrets.
import {execFileSync} from 'node:child_process'
import {readFile,writeFile,rename,chmod} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../',import.meta.url))
try{
 const status=JSON.parse(execFileSync('npx',['--yes','supabase@2.116.0','status','--workdir',root,'-o','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}))
 const key=status.ANON_KEY
 if(typeof key!=='string'||!key)throw new Error('Local browser key unavailable')
 const file=new URL('../.env',import.meta.url)
 let content=await readFile(file,'utf8')
 const settings={VITE_DATA_MODE:'supabase',VITE_SUPABASE_URL:'http://127.0.0.1:54321',VITE_SUPABASE_PUBLISHABLE_KEY:key,HEVY_LIVE_ENABLED:'true',HEVY_CONFIGURED_SCOPES:'read-workout,read-routine,read-exercise,read-body-measurement,read-profile'}
 for(const [name,value] of Object.entries(settings)){
  const line=`${name}=${JSON.stringify(value)}`
  const pattern=new RegExp(`^${name}=.*$`,'m')
  content=pattern.test(content)?content.replace(pattern,()=>line):content.trimEnd()+'\n'+line+'\n'
 }
 const temp=new URL('../.env.configure.tmp',import.meta.url)
 await writeFile(temp,content,{mode:0o600});await chmod(temp,0o600);await rename(temp,file)
 const email=process.argv[2]?.trim().toLowerCase()
 if(email){
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Invalid invitation email')
  const sql=`insert into public.authorized_emails(email,active) values('${email.replaceAll("'","''")}',true) on conflict(email) do update set active=true;`
  execFileSync('docker',['exec','-i','supabase_db_performance_tracker','psql','-X','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres','-q'],{input:sql,stdio:['pipe','ignore','pipe']})
 }
 console.log('Configured local browser mode, read-only Hevy test and requested invitation. Values withheld.')
}catch{console.error('Local configuration failed; check the running Supabase stack. No secret output was printed.');process.exitCode=1}
