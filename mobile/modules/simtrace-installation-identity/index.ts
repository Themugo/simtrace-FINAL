/**
 * JS surface of the SIMTRACE installation identity native module.
 * Requires a development/production build (EAS). In Expo Go the module is absent and
 * `isAvailable` is false: the app then reports enrollment as unavailable rather than
 * inventing a key.
 */
import { requireOptionalNativeModule } from "expo-modules-core";

export type KeyStorage = "android_strongbox" | "android_tee_keystore" | "ios_secure_enclave" | "unknown";

interface NativeIdentity {
  platform: "android" | "ios";
  generateKey(alias: string, preferStrongBox: boolean): Promise<{ publicKeySpki: string; storage: KeyStorage }>;
  hasKey(alias: string): Promise<boolean>;
  deleteKey(alias: string): Promise<boolean>;
  sign(alias: string, payload: string): Promise<string>;
  randomNonce(bytes: number): Promise<string>;
  requestIntegrityToken(cloudProjectNumber: number, requestHash: string): Promise<string>;
  appAttestSupported(): Promise<boolean>;
  appAttestGenerateKey?(): Promise<string>;
  appAttestAttestKey?(keyId: string, clientDataHashBase64: string): Promise<string>;
  appAttestAssertion?(keyId: string, clientData: string): Promise<string>;
}

const native = requireOptionalNativeModule<NativeIdentity>("SimtraceInstallationIdentity");

export const isAvailable = native != null;
export default native;
