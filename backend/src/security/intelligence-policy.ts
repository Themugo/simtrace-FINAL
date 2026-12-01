import { hasSecurityPermission, normalizeRole } from './policy.js';
export type IntelligenceSensitivity = 'STANDARD' | 'SENSITIVE' | 'RESTRICTED';
export type IntelligencePurpose = 'operations' | 'security' | 'recovery' | 'investigation' | 'fraud' | 'compliance';
const PURPOSES = new Set<IntelligencePurpose>(['operations','security','recovery','investigation','fraud','compliance']);
const PRIVILEGED = new Set(['ADMIN','POLICE','TELECOM']);
export function validateIntelligenceAccess(input:{role?:string;purpose?:string;sensitivity?:string;authorization?:string;consent?:string}):{allowed:boolean;reason?:string}{
 const role=normalizeRole(input.role); if(!hasSecurityPermission(role,'VIEW_INTELLIGENCE')) return {allowed:false,reason:'Intelligence access permission is required'};
 if(!PURPOSES.has(input.purpose as IntelligencePurpose)) return {allowed:false,reason:'A declared intelligence purpose is required'};
 const sensitivity=(input.sensitivity||'STANDARD').toUpperCase() as IntelligenceSensitivity;
 if(!['STANDARD','SENSITIVE','RESTRICTED'].includes(sensitivity)) return {allowed:false,reason:'Invalid intelligence sensitivity'};
 if(sensitivity!=='STANDARD'&&!PRIVILEGED.has(role)) return {allowed:false,reason:'Sensitive intelligence requires a privileged role'};
 if(sensitivity==='RESTRICTED'&&input.authorization!=='granted') return {allowed:false,reason:'Restricted intelligence requires explicit authorization'};
 if(sensitivity!=='STANDARD'&&input.consent!=='granted'&&!['investigation','fraud','compliance'].includes(input.purpose||'')) return {allowed:false,reason:'Sensitive intelligence requires consent unless an authorized investigative/compliance purpose applies'};
 return {allowed:true};
}
