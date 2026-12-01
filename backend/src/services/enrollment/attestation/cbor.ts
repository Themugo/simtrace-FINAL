/**
 * Minimal, strict CBOR (RFC 8949) codec for Apple App Attest objects.
 * Supports: unsigned/negative integers, byte strings, text strings, arrays, maps,
 * false/true/null. Rejects indefinite lengths, tags, floats and trailing bytes, and
 * bounds nesting depth and item counts so hostile input cannot exhaust memory.
 */
export type CborValue = number | Buffer | string | CborValue[] | Map<CborValue, CborValue> | boolean | null;

export class CborError extends Error {}

const MAX_DEPTH = 16;
const MAX_ITEMS = 4096;

export function decodeCbor(input: Buffer): CborValue {
  let offset = 0;
  let items = 0;

  const need = (count: number) => {
    if (offset + count > input.length) throw new CborError("Unexpected end of CBOR data");
  };

  const readLength = (info: number): number => {
    if (info < 24) return info;
    if (info === 24) { need(1); return input.readUInt8(offset++); }
    if (info === 25) { need(2); const v = input.readUInt16BE(offset); offset += 2; return v; }
    if (info === 26) { need(4); const v = input.readUInt32BE(offset); offset += 4; return v; }
    if (info === 27) {
      need(8);
      const v = input.readBigUInt64BE(offset); offset += 8;
      if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new CborError("CBOR integer too large");
      return Number(v);
    }
    throw new CborError("Indefinite-length or reserved CBOR encodings are not accepted");
  };

  const read = (depth: number): CborValue => {
    if (depth > MAX_DEPTH) throw new CborError("CBOR nesting too deep");
    if (++items > MAX_ITEMS) throw new CborError("CBOR item limit exceeded");
    need(1);
    const initial = input.readUInt8(offset++);
    const major = initial >> 5;
    const info = initial & 0x1f;
    switch (major) {
      case 0: return readLength(info);
      case 1: return -1 - readLength(info);
      case 2: { const length = readLength(info); need(length); const value = Buffer.from(input.subarray(offset, offset + length)); offset += length; return value; }
      case 3: { const length = readLength(info); need(length); const value = input.subarray(offset, offset + length).toString("utf8"); offset += length; return value; }
      case 4: {
        const length = readLength(info);
        if (length > MAX_ITEMS) throw new CborError("CBOR array too large");
        const out: CborValue[] = [];
        for (let i = 0; i < length; i += 1) out.push(read(depth + 1));
        return out;
      }
      case 5: {
        const length = readLength(info);
        if (length > MAX_ITEMS) throw new CborError("CBOR map too large");
        const out = new Map<CborValue, CborValue>();
        for (let i = 0; i < length; i += 1) {
          const key = read(depth + 1);
          out.set(key, read(depth + 1));
        }
        return out;
      }
      case 7:
        if (info === 20) return false;
        if (info === 21) return true;
        if (info === 22) return null;
        throw new CborError("Unsupported CBOR simple/float value");
      default:
        throw new CborError("CBOR tags are not accepted");
    }
  };

  const value = read(0);
  if (offset !== input.length) throw new CborError("Trailing bytes after CBOR item");
  return value;
}

export function cborMapGet(value: CborValue, key: string): CborValue | undefined {
  if (!(value instanceof Map)) return undefined;
  return value.get(key);
}

// Encoder — used by tests and tooling to build fixtures.
function head(major: number, length: number): Buffer {
  if (length < 24) return Buffer.from([(major << 5) | length]);
  if (length < 0x100) return Buffer.from([(major << 5) | 24, length]);
  if (length < 0x10000) { const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(length, 1); return b; }
  const b = Buffer.alloc(5); b[0] = (major << 5) | 26; b.writeUInt32BE(length, 1); return b;
}

export function encodeCbor(value: CborValue | Record<string, CborValue>): Buffer {
  if (value === null) return Buffer.from([0xf6]);
  if (value === true) return Buffer.from([0xf5]);
  if (value === false) return Buffer.from([0xf4]);
  if (typeof value === "number") return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  if (typeof value === "string") { const bytes = Buffer.from(value, "utf8"); return Buffer.concat([head(3, bytes.length), bytes]); }
  if (Array.isArray(value)) return Buffer.concat([head(4, value.length), ...value.map((item) => encodeCbor(item))]);
  const entries = value instanceof Map ? [...value.entries()] : Object.entries(value);
  return Buffer.concat([head(5, entries.length), ...entries.flatMap(([k, v]) => [encodeCbor(k as CborValue), encodeCbor(v as CborValue)])]);
}
