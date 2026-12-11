import { HEALTH_BODY_LIMIT, isHealthUUID, parseHealthBatch } from '../../../packages/contracts/apple-health.ts'

interface Database {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string } | null }>
}
export function createAppleHealthHandler(options: {
  db: Database; authenticate(token: string): Promise<string | null>; enabled: boolean; pairingEnabled?: boolean
}) {
  const json = (status: number, data: unknown) => new Response(JSON.stringify(data), {status, headers: {'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
  const digest = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), b=>b.toString(16).padStart(2,'0')).join('')
  return async (request: Request): Promise<Response> => {
    // Native-only endpoint. No browser CORS, cookies, machine-agent token or anonymous fallback.
    const action = new URL(request.url).pathname.split('/').pop()
    if (!options.enabled && !(options.pairingEnabled && (action === 'pair' || action === 'disconnect'))) return json(503,{error:'apple_health_not_enabled'})
    if (request.method !== 'POST' || !['pair','batch','disconnect'].includes(action ?? '')) return json(404,{error:'not_found'})
    const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]
    if (!token) return json(401,{error:'authentication_required'})
    try {
      const owner = await options.authenticate(token)
      if (!owner) return json(401,{error:'authentication_required'})
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return json(400,{error:'invalid_request'})
      // Bound the actual streamed bytes; Content-Length is untrusted/optional.
      const reader=request.body?.getReader(); const parts: Uint8Array[]=[]; let bytes=0
      if (!reader) return json(400,{error:'invalid_request'})
      while (true) {
        const part=await reader.read(); if(part.done) break
        bytes+=part.value.byteLength
        if(bytes>HEALTH_BODY_LIMIT) { await reader.cancel(); return json(413,{error:'request_too_large'}) }
        parts.push(part.value)
      }
      const bodyBytes=new Uint8Array(bytes); let offset=0
      for(const part of parts) {bodyBytes.set(part,offset);offset+=part.byteLength}
      let body: unknown
      try {body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bodyBytes))} catch {return json(400,{error:'invalid_request'})}
      let result: Awaited<ReturnType<Database['rpc']>>
      if (action==='pair') {
        if(!body || typeof body!=='object' || Array.isArray(body) || (Object.keys(body).length!==1 || !Object.hasOwn(body,'device_id')) || !isHealthUUID((body as {device_id?:unknown}).device_id)) return json(400,{error:'invalid_request'})
        const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')
        result=await options.db.rpc('apple_health_pair',{p_user:owner,p_device:(body as {device_id:string}).device_id,p_digest:await digest(secret)})
        if(!result.error) return json(200,{schema_version:'apple-health.v1',data:{...result.data as object,device_token:secret}})
      } else if(action==='disconnect') {
        if(!body || typeof body!=='object' || Array.isArray(body) || Object.keys(body).length) return json(400,{error:'invalid_request'})
        result=await options.db.rpc('apple_health_disconnect',{p_user:owner})
      } else {
        let batch
        try {batch=parseHealthBatch(body)} catch {return json(400,{error:'invalid_health_batch'})}
        const secret=request.headers.get('x-health-device-token')
        if(!secret || !/^[0-9a-f]{64}$/.test(secret)) return json(401,{error:'device_authentication_required'})
        result=await options.db.rpc('apple_health_commit',{p_user:owner,p_digest:await digest(secret),p_batch:batch})
      }
      if(result.error) {
        const code=result.error.code
        return json(code==='42501'?403:code==='40001'?409:code==='22023'||code?.startsWith('23')?400:503,{error:code==='42501'?'access_denied':code==='40001'?'checkpoint_conflict':code==='22023'||code?.startsWith('23')?'invalid_health_batch':'temporarily_unavailable'})
      }
      return json(200,{schema_version:'apple-health.v1',data:result.data})
    } catch {return json(503,{error:'temporarily_unavailable'})}
  }
}
