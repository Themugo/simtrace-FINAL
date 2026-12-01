import { env } from "./environment.js";

export interface SupabaseUser { id: string; email?: string; phone?: string; user_metadata?: Record<string, unknown>; }
export interface SupabaseSession { access_token: string; refresh_token?: string; expires_at?: number; user: SupabaseUser; }
function config(){if(!env.SUPABASE_URL||!env.SUPABASE_ANON_KEY)throw new Error("SUPABASE_URL and SUPABASE_ANON_KEY are required");return {url:env.SUPABASE_URL.replace(/\/$/,""),anon:env.SUPABASE_ANON_KEY};}
export async function signInWithPassword(identifier:string,password:string):Promise<SupabaseSession>{const c=config();const body=identifier.includes("@")?{email:identifier,password}:{phone:identifier,password};const r=await fetch(`${c.url}/auth/v1/token?grant_type=password`,{method:"POST",headers:{"Content-Type":"application/json","apikey":c.anon},body:JSON.stringify(body)});const data=await r.json() as any;if(!r.ok||!data.access_token||!data.user)throw new Error(data.error_description||data.msg||data.error||"Supabase authentication failed");return data as SupabaseSession;}
export async function getSupabaseUser(accessToken:string):Promise<SupabaseUser>{const c=config();const r=await fetch(`${c.url}/auth/v1/user`,{headers:{apikey:c.anon,Authorization:`Bearer ${accessToken}`}});const data=await r.json() as any;if(!r.ok||!data?.id)throw new Error(data?.msg||"Invalid Supabase access token");return data as SupabaseUser;}

export async function signUpWithPassword(input:{email?:string;phone?:string;password:string;name?:string}):Promise<SupabaseSession|null>{
  const c=config();
  const body:any={password:input.password,data:{display_name:input.name??null}};
  if(input.email) body.email=input.email; else if(input.phone) body.phone=input.phone; else throw new Error('Email or phone is required');
  const r=await fetch(`${c.url}/auth/v1/signup`,{method:'POST',headers:{'Content-Type':'application/json',apikey:c.anon},body:JSON.stringify(body)});
  const data=await r.json() as any;
  if(!r.ok) throw new Error(data?.msg||data?.error_description||data?.error||'Supabase registration failed');
  if(!data.access_token) return null;
  return data as SupabaseSession;
}
export async function refreshSupabaseSession(refreshToken:string):Promise<SupabaseSession>{
  const c=config();
  const r=await fetch(`${c.url}/auth/v1/token?grant_type=refresh_token`,{method:'POST',headers:{'Content-Type':'application/json',apikey:c.anon},body:JSON.stringify({refresh_token:refreshToken})});
  const data=await r.json() as any;
  if(!r.ok||!data.access_token) throw new Error(data?.msg||data?.error_description||'Supabase session refresh failed');
  return data as SupabaseSession;
}
export async function signOutSupabase(accessToken:string):Promise<void>{
  const c=config();
  await fetch(`${c.url}/auth/v1/logout`,{method:'POST',headers:{apikey:c.anon,Authorization:`Bearer ${accessToken}`}});
}
export async function sendPasswordReset(email:string,redirectTo?:string):Promise<void>{
  const c=config();
  const r=await fetch(`${c.url}/auth/v1/recover`,{method:'POST',headers:{'Content-Type':'application/json',apikey:c.anon},body:JSON.stringify({email,redirect_to:redirectTo})});
  if(!r.ok){const d=await r.json().catch(()=>({})) as {msg?: string; error_description?: string};throw new Error(d.msg||d.error_description||'Password recovery request failed');}
}
export async function updateSupabasePassword(accessToken:string,password:string):Promise<void>{
  const c=config(); const r=await fetch(`${c.url}/auth/v1/user`,{method:'PUT',headers:{'Content-Type':'application/json',apikey:c.anon,Authorization:`Bearer ${accessToken}`},body:JSON.stringify({password})});
  if(!r.ok){const d=await r.json().catch(()=>({})) as {msg?: string; error_description?: string};throw new Error(d.msg||d.error_description||'Password update failed');}
}
