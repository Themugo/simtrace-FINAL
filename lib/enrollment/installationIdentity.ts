/**
 * Web installation identity (SIMTRACE protocol v1).
 *
 * - Generates an ECDSA P-256 key pair with WebCrypto and `extractable: false`, so the
 *   private key can be used for signing but cannot be exported by page scripts.
 * - Persists the CryptoKey objects in IndexedDB (structured clone keeps them
 *   non-extractable). This is SOFTWARE key storage in the browser profile: it is NOT
 *   hardware-backed and browsers cannot provide platform attestation, so web
 *   installations top out at enrollment level L1 and the UI says so.
 * - Signs with the canonical request format verified by the backend.
 */

const DB_NAME = 'simtrace-installation';
const STORE = 'identities';

export interface StoredIdentity {
  userId: string;
  installationId: string | null;
  keyPair: CryptoKeyPair;
  createdAt: string;
}

function hasWebCrypto(): boolean {
  return typeof window !== 'undefined' && !!window.crypto?.subtle && typeof indexedDB !== 'undefined';
}

export function webInstallationSupport(): { supported: boolean; reason?: string } {
  if (!hasWebCrypto()) return { supported: false, reason: 'This browser does not provide WebCrypto and IndexedDB.' };
  if (typeof window !== 'undefined' && !window.isSecureContext) return { supported: false, reason: 'Secure installation keys require HTTPS.' };
  return { supported: true };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'userId' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = run(db.transaction(STORE, mode).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadIdentity(userId: string): Promise<StoredIdentity | null> {
  return (await tx<StoredIdentity | undefined>('readonly', (store) => store.get(userId))) ?? null;
}

export async function saveIdentity(identity: StoredIdentity): Promise<void> {
  await tx('readwrite', (store) => store.put(identity));
}

export async function clearIdentity(userId: string): Promise<void> {
  await tx('readwrite', (store) => store.delete(userId));
}

export async function createKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
}

// ── Encoding helpers ──────────────────────────────────────────────────────

export function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < view.length; i += 1) binary += String.fromCharCode(view[i]);
  return btoa(binary);
}

export function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256(data: string | Uint8Array): Promise<ArrayBuffer> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  return crypto.subtle.digest('SHA-256', bytes);
}

/** Converts a WebCrypto IEEE-P1363 (r||s) ECDSA signature to ASN.1 DER, as the protocol requires. */
export function p1363ToDer(signature: Uint8Array): Uint8Array {
  if (signature.length !== 64) throw new Error('Unexpected P-256 signature length');
  const integer = (bytes: Uint8Array) => {
    let start = 0;
    while (start < bytes.length - 1 && bytes[start] === 0) start += 1;
    let value = bytes.slice(start);
    if (value[0] & 0x80) value = Uint8Array.from([0, ...value]);
    return Uint8Array.from([0x02, value.length, ...value]);
  };
  const r = integer(signature.slice(0, 32));
  const s = integer(signature.slice(32));
  return Uint8Array.from([0x30, r.length + s.length, ...r, ...s]);
}

export async function exportPublicKey(keyPair: CryptoKeyPair): Promise<{ spkiBase64: string; keyId: string }> {
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey));
  return { spkiBase64: toBase64(spki), keyId: toBase64Url(await sha256(spki)) };
}

export async function signPayload(keyPair: CryptoKeyPair, payload: string): Promise<string> {
  const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keyPair.privateKey, new TextEncoder().encode(payload)));
  return toBase64(p1363ToDer(raw));
}

export function proofOfPossessionPayload(installationId: string, purpose: string, challenge: string, keyId: string): string {
  return ['SIMTRACE-POP-V1', installationId, purpose, challenge, keyId].join('\n');
}

export async function canonicalRequest(input: { method: string; path: string; installationId: string; keyId: string; timestamp: string; nonce: string; body: string }): Promise<string> {
  return [
    'SIMTRACE-REQ-V1', input.method.toUpperCase(), input.path, input.installationId, input.keyId, input.timestamp, input.nonce,
    toBase64Url(await sha256(input.body)),
  ].join('\n');
}

export async function signedHeaders(identity: StoredIdentity, method: string, path: string, body: string): Promise<Record<string, string>> {
  if (!identity.installationId) throw new Error('Installation is not registered yet');
  const { keyId } = await exportPublicKey(identity.keyPair);
  const timestamp = String(Date.now());
  const nonce = toBase64Url(crypto.getRandomValues(new Uint8Array(18)));
  const payload = await canonicalRequest({ method, path, installationId: identity.installationId, keyId, timestamp, nonce, body });
  return {
    'X-Simtrace-Installation': identity.installationId,
    'X-Simtrace-Key-Id': keyId,
    'X-Simtrace-Timestamp': timestamp,
    'X-Simtrace-Nonce': nonce,
    'X-Simtrace-Signature': await signPayload(identity.keyPair, payload),
  };
}
