// One local command for the private pilot. Does not publish to the internet.
import { spawn, spawnSync } from 'node:child_process'
import { loadBootstrap } from './infisical.mjs'
loadBootstrap()
const children=[]
let closing=false
function stop(code=0) { if(closing)return;closing=true;for(const child of children)child.kill('SIGTERM');process.exitCode=code }
process.once('SIGINT',()=>stop());process.once('SIGTERM',()=>stop())
try {
  const origin=new URL(process.env.COMPANION_ORIGIN)
  if(origin.protocol!=='https:'||!origin.hostname.endsWith('.ts.net')||origin.origin!==process.env.COMPANION_ORIGIN)throw new Error()
  if(spawnSync(process.execPath,['scripts/build-private-cockpit.mjs'],{stdio:'inherit'}).status!==0)throw new Error()
  const backend=spawn(process.execPath,['scripts/start-local.mjs'],{stdio:['ignore','pipe','inherit']});children.push(backend)
  backend.on('error',()=>stop(1));backend.stdout.pipe(process.stdout,{end:false})
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error()),240000)
    backend.stdout.on('data',data=>{if(data.toString().includes('Local stack ready.')){clearTimeout(timer);resolve()}})
    backend.once('exit',()=>{clearTimeout(timer);reject(new Error())})
  })
  if(closing)throw new Error()
  const proxy=spawn(process.execPath,['scripts/companion-proxy.mjs'],{stdio:'inherit'});children.push(proxy)
  proxy.on('error',()=>stop(1));proxy.on('exit',code=>stop(code??1));backend.on('exit',code=>stop(code??1))
  const serve=spawnSync('tailscale',['serve','--bg','--https=443','http://127.0.0.1:54329'],{stdio:'inherit'})
  if(serve.status!==0)throw new Error()
  console.log('Private cockpit: '+origin.origin+' — keep this terminal and both Tailscale connections running.')
} catch {console.error('Cockpit startup failed. Check Docker, Tailscale, local configuration and whether another proxy is running.');stop(1)}
