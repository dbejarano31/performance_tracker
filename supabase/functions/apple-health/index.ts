import { createClient } from 'npm:@supabase/supabase-js@2.114.0'
import { createAppleHealthHandler } from '../_shared/apple-health.ts'
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
Deno.serve(createAppleHealthHandler({db,enabled:Deno.env.get('APPLE_HEALTH_ENABLED')==='true',pairingEnabled:Deno.env.get('APPLE_HEALTH_PAIRING_ENABLED')==='true',async authenticate(token) {
 const {data,error}=await db.auth.getUser(token)
 return error?null:data.user?.id??null
}}))
