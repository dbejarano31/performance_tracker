import { describe,expect,it,vi } from 'vitest'
import { createHevyHandlers,openTokens,sealTokens,stateDigest } from '../supabase/functions/_shared/hevy'
const binding = { user_id:'synthetic-owner',connection_id:'synthetic-connection',generation:1 }
const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)))
function setup(enabled=true,scopes?:string[]) {
  let consumed=false
  const rpc=vi.fn(async (name:string,_args:Record<string,unknown>):Promise<{data:unknown;error:unknown}> => {
    if(name==='hevy_begin_oauth') return {data:[{connection_id:binding.connection_id,generation:1}],error:null}
    if(name==='hevy_consume_oauth') { const data=consumed?[]:[binding]; consumed=true; return {data,error:null} }
    return {data:true,error:null}
  })
  const provider=vi.fn<typeof fetch>().mockResolvedValue(Response.json({access_token:'synthetic-access',refresh_token:'synthetic-refresh',user_id:'synthetic-subject',expires_in:3600,token_type:'Bearer'}))
  const authenticate=vi.fn(async (token:string)=>token==='browser-token' ? binding.user_id : null)
  const handlers=createHevyHandlers({db:{rpc},authenticate,origin:'http://127.0.0.1:5173',redirectUri:'http://127.0.0.1:54321/functions/v1/hevy-oauth-callback',clientId:'synthetic-client',clientSecret:'synthetic-secret',encryptionKey:key,enabled,scopes,fetch:provider})
  const start=(origin='http://127.0.0.1:5173',token='browser-token')=>handlers.connect(new Request('http://127.0.0.1:54321/functions/v1/hevy-connect',{method:'POST',headers:{Origin:origin,Authorization:`Bearer ${token}`}}))
  return {rpc,provider,handlers,start}
}
async function attempt(test:ReturnType<typeof setup>) {
  const response=await test.start()
  const url=new URL((await response.json()).authorization_url)
  const cookie=response.headers.get('set-cookie')!.split(';')[0]
  const state=url.searchParams.get('state')!
  return {response,url,cookie,state,callback:(suffix='code=synthetic-code',includeCookie=true)=>test.handlers.callback(new Request(`http://127.0.0.1:54321/functions/v1/hevy-oauth-callback?state=${state}&${suffix}`,{headers:includeCookie?{Cookie:cookie}:{}}))}
}
describe('Hevy OAuth handler security',()=>{
  it('authenticates and binds unpredictable state to the actual owner and browser',async()=>{
    const test=setup();const a=await attempt(test)
    expect(a.state).toMatch(/^[a-f0-9]{64}$/)
    expect(test.rpc).toHaveBeenCalledWith('hevy_begin_oauth',{p_user:binding.user_id,p_digest:await stateDigest(a.state)})
    expect(a.url.origin).toBe('https://hevy.com')
    expect(a.response.headers.get('set-cookie')).toContain('HttpOnly; SameSite=Lax')
    expect(a.response.headers.get('cache-control')).toBe('no-store')
  })
  it('blocks anonymous/invalid identities and foreign origins',async()=>{
    const test=setup()
    expect((await test.start('https://attacker.example')).status).toBe(403)
    expect((await test.start(undefined,'invalid')).status).toBe(401)
    expect(test.rpc).not.toHaveBeenCalled();expect(test.provider).not.toHaveBeenCalled()
  })
  it('does not contact the provider or allocate state before the live gate is enabled',async()=>{
    const test=setup(false)
    expect((await test.start()).status).toBe(503)
    expect(test.rpc).not.toHaveBeenCalled();expect(test.provider).not.toHaveBeenCalled()
  })
  it('denies inactive enrollment even through the privileged handler',async()=>{
    const test=setup();test.rpc.mockResolvedValue({data:null,error:{code:'42501'}})
    expect((await test.start()).status).toBe(403)
  })
  it('rejects a callback opened in another browser before consuming state',async()=>{
    const test=setup();const a=await attempt(test);test.rpc.mockClear()
    const result=await a.callback('code=synthetic-code',false)
    expect(result.headers.get('location')).toContain('invalid_state')
    expect(test.rpc).not.toHaveBeenCalled();expect(test.provider).not.toHaveBeenCalled()
  })
  it('exchanges once, stores only an authenticated encrypted envelope and rejects replay',async()=>{
    const test=setup();const a=await attempt(test)
    const result=await a.callback()
    expect(result.headers.get('location')).toBe('http://127.0.0.1:5173/settings?hevy=connected')
    expect(JSON.stringify([...result.headers])).not.toContain('synthetic-access')
    const stored=test.rpc.mock.calls.find(([name])=>name==='hevy_finish_oauth')![1]
    expect(stored.p_ciphertext).not.toContain('synthetic-access')
    expect(await openTokens(stored.p_ciphertext as string,key,binding)).toEqual({access_token:'synthetic-access',refresh_token:'synthetic-refresh',user_id:'synthetic-subject'})
    expect((await a.callback()).headers.get('location')).toContain('invalid_state')
    expect(test.provider).toHaveBeenCalledTimes(1)
  })
  it('records the actual configured read-only grant rather than claiming fewer scopes',async()=>{
    const scopes=['read-workout','read-routine','read-exercise','read-body-measurement','read-profile']
    const test=setup(true,scopes);const a=await attempt(test);await a.callback()
    expect(test.rpc.mock.calls.find(([name])=>name==='hevy_finish_oauth')![1].p_scopes).toEqual(scopes)
    expect(()=>setup(true,['read-workout','read-exercise','modify-workout'])).toThrow('invalid_scope_configuration')
  })
  it('does not exchange a cancelled authorization and exposes no provider error text',async()=>{
    const test=setup();const a=await attempt(test)
    const result=await a.callback('error=access_denied&error_description=private')
    expect(result.headers.get('location')).toContain('hevy=failed')
    expect(JSON.stringify([...result.headers])).not.toContain('private')
    expect(test.provider).not.toHaveBeenCalled()
  })
  it('rejects malformed token responses without storing credentials',async()=>{
    const test=setup();test.provider.mockResolvedValue(Response.json({access_token:'synthetic-access'}))
    const a=await attempt(test)
    expect((await a.callback()).headers.get('location')).toContain('hevy=failed')
    expect(test.rpc.mock.calls.some(([name])=>name==='hevy_finish_oauth')).toBe(false)
  })
  it('rejects a callback whose generation was invalidated during token exchange',async()=>{
    const test=setup();const a=await attempt(test)
    const original=test.rpc.getMockImplementation()!
    test.rpc.mockImplementation(async(name,args)=>name==='hevy_finish_oauth'?{data:false,error:null}:original(name,args))
    expect((await a.callback()).headers.get('location')).toContain('invalid_state')
  })
  it('binds encryption to the owner, connection and generation',async()=>{
    const sealed=await sealTokens({access_token:'synthetic'},key,binding)
    await expect(openTokens(sealed,key,{...binding,user_id:'another-owner'})).rejects.toThrow()
    await expect(openTokens(sealed,key,{...binding,generation:2})).rejects.toThrow()
    await expect(openTokens(sealed.replace('v1.','v2.'),key,binding)).rejects.toThrow()
  })
})
