import type { BusinessVerificationProvider } from "./types.js";
const providers = new Map<string,BusinessVerificationProvider>();
export function registerBusinessVerificationProvider(provider:BusinessVerificationProvider) {
  if(providers.has(provider.code)) throw new Error(`Verification provider already registered: ${provider.code}`);
  providers.set(provider.code,provider);
}
export function getBusinessVerificationProvider(code:string) {
  const provider=providers.get(code);
  if(!provider) throw new Error(`Verification provider is not configured: ${code}`);
  return provider;
}
export function listBusinessVerificationProviders() { return [...providers.keys()]; }
