/**
 * Encrypted-at-rest storage for recovery-network state.
 *
 *  - Beacon secrets and scanner state: expo-secure-store (Android Keystore / iOS Keychain).
 *  - Observation queue: AES-256 (crypto-js, CBC + HMAC-SHA256 encrypt-then-MAC) in AsyncStorage,
 *    with keys kept in secure-store. The queue is too large for some secure-store backends.
 *    It holds the phone's own approximate positions, so it is encrypted, bounded and cleared on
 *    withdrawal.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import CryptoJS from "crypto-js";
import type { QueueStorage } from "./observationQueue";

const QUEUE_KEY = "simtrace.recoveryNetwork.queue.v1";
const QUEUE_KEYS_ID = "simtrace_rn_queue_keys_v1";
const SECURE_OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

async function queueKeys(randomHex: (bytes: number) => Promise<string>): Promise<{ enc: string; mac: string }> {
  const existing = await SecureStore.getItemAsync(QUEUE_KEYS_ID, SECURE_OPTIONS);
  if (existing) return JSON.parse(existing);
  const keys = { enc: await randomHex(32), mac: await randomHex(32) };
  await SecureStore.setItemAsync(QUEUE_KEYS_ID, JSON.stringify(keys), SECURE_OPTIONS);
  return keys;
}

export function sealQueue(plaintext: string, keys: { enc: string; mac: string }, ivHex: string): string {
  const iv = CryptoJS.enc.Hex.parse(ivHex);
  const ciphertext = CryptoJS.AES.encrypt(plaintext, CryptoJS.enc.Hex.parse(keys.enc), { iv, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 }).ciphertext.toString(CryptoJS.enc.Base64);
  const mac = CryptoJS.HmacSHA256(`${ivHex}.${ciphertext}`, CryptoJS.enc.Hex.parse(keys.mac)).toString(CryptoJS.enc.Hex);
  return JSON.stringify({ v: 1, iv: ivHex, c: ciphertext, m: mac });
}

export function openQueue(sealed: string, keys: { enc: string; mac: string }): string {
  const box = JSON.parse(sealed) as { v: number; iv: string; c: string; m: string };
  const expected = CryptoJS.HmacSHA256(`${box.iv}.${box.c}`, CryptoJS.enc.Hex.parse(keys.mac)).toString(CryptoJS.enc.Hex);
  if (box.v !== 1 || expected !== box.m) throw new Error("Queue integrity check failed");
  const words = CryptoJS.AES.decrypt({ ciphertext: CryptoJS.enc.Base64.parse(box.c) } as never, CryptoJS.enc.Hex.parse(keys.enc), { iv: CryptoJS.enc.Hex.parse(box.iv), mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 });
  return words.toString(CryptoJS.enc.Utf8);
}

export function encryptedQueueStorage(randomHex: (bytes: number) => Promise<string>): QueueStorage {
  return {
    async load() {
      const sealed = await AsyncStorage.getItem(QUEUE_KEY);
      if (!sealed) return null;
      return openQueue(sealed, await queueKeys(randomHex));
    },
    async save(serialised) {
      await AsyncStorage.setItem(QUEUE_KEY, sealQueue(serialised, await queueKeys(randomHex), await randomHex(16)));
    },
    async clear() {
      await AsyncStorage.removeItem(QUEUE_KEY);
    },
  };
}

/* ── Beacon secrets (one per protected device on this phone) ─────────────────────────── */
export interface StoredBeacon { deviceId: string; secret: string; keyVersion: number; rotationPeriodSeconds: number; expiresAt: string }

const beaconKey = (deviceId: string) => `simtrace_rn_beacon_${deviceId.replace(/[^A-Za-z0-9]/g, "")}`;

export async function saveBeacon(beacon: StoredBeacon): Promise<void> {
  await SecureStore.setItemAsync(beaconKey(beacon.deviceId), JSON.stringify(beacon), SECURE_OPTIONS);
}
export async function loadBeacon(deviceId: string): Promise<StoredBeacon | null> {
  const raw = await SecureStore.getItemAsync(beaconKey(deviceId), SECURE_OPTIONS);
  return raw ? (JSON.parse(raw) as StoredBeacon) : null;
}
export async function deleteBeacon(deviceId: string): Promise<void> {
  await SecureStore.deleteItemAsync(beaconKey(deviceId), SECURE_OPTIONS);
}

/* ── Scanner participation state ──────────────────────────────────────────────────────── */
export interface StoredScanner { scannerId: string; userId?: string; consentVersion: string; backgroundScanning: boolean; expiresAt?: string; backoff?: { failures: number; retryAt: number } }
const SCANNER_KEY = "simtrace_rn_scanner_v1";

export async function saveScanner(state: StoredScanner): Promise<void> {
  await SecureStore.setItemAsync(SCANNER_KEY, JSON.stringify(state), SECURE_OPTIONS);
}
export async function loadScanner(): Promise<StoredScanner | null> {
  const raw = await SecureStore.getItemAsync(SCANNER_KEY, SECURE_OPTIONS);
  return raw ? (JSON.parse(raw) as StoredScanner) : null;
}
export async function deleteScanner(): Promise<void> {
  await SecureStore.deleteItemAsync(SCANNER_KEY, SECURE_OPTIONS);
}
