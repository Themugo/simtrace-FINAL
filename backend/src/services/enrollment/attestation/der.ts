/** Minimal DER TLV reader used to extract a single X.509 extension. Not a general ASN.1 library. */
export interface Tlv { tag: number; constructed: boolean; header: number; length: number; start: number; end: number; value: Buffer }

export class DerError extends Error {}

export function readTlv(buffer: Buffer, offset = 0): Tlv {
  if (offset + 2 > buffer.length) throw new DerError("DER truncated");
  const tag = buffer[offset];
  if ((tag & 0x1f) === 0x1f) throw new DerError("High-tag-number DER form not supported");
  let length = buffer[offset + 1];
  let header = 2;
  if (length & 0x80) {
    const count = length & 0x7f;
    if (count === 0 || count > 4) throw new DerError("Unsupported DER length");
    if (offset + 2 + count > buffer.length) throw new DerError("DER truncated");
    length = 0;
    for (let i = 0; i < count; i += 1) length = (length * 256) + buffer[offset + 2 + i];
    header += count;
  }
  const start = offset + header;
  const end = start + length;
  if (end > buffer.length) throw new DerError("DER value exceeds buffer");
  return { tag, constructed: (tag & 0x20) !== 0, header, length, start, end, value: buffer.subarray(start, end) };
}

export function children(tlv: Tlv): Tlv[] {
  if (!tlv.constructed) throw new DerError("Not a constructed DER element");
  const out: Tlv[] = [];
  let offset = 0;
  while (offset < tlv.value.length) {
    const child = readTlv(tlv.value, offset);
    out.push(child);
    offset = child.end;
    if (out.length > 1024) throw new DerError("Too many DER children");
  }
  return out;
}

/** Returns the raw extnValue OCTET STRING contents for the extension with the given DER-encoded OID. */
export function findCertificateExtension(certificateDer: Buffer, oidDer: Buffer): Buffer | null {
  const certificate = readTlv(certificateDer);
  const [tbs] = children(certificate);
  const extensionsWrapper = children(tbs).find((child) => child.tag === 0xa3);
  if (!extensionsWrapper) return null;
  const [extensionsSequence] = children(extensionsWrapper);
  for (const extension of children(extensionsSequence)) {
    const parts = children(extension);
    if (parts[0]?.tag !== 0x06 || !parts[0].value.equals(oidDer)) continue;
    const octet = parts[parts.length - 1];
    if (octet.tag !== 0x04) throw new DerError("Extension value is not an OCTET STRING");
    return Buffer.from(octet.value);
  }
  return null;
}

/** Apple App Attest nonce extension: SEQUENCE { [1] EXPLICIT OCTET STRING nonce }. */
export const APPLE_NONCE_OID = Buffer.from([0x2a, 0x86, 0x48, 0x86, 0xf7, 0x63, 0x64, 0x08, 0x02]); // 1.2.840.113635.100.8.2

export function extractAppleNonce(certificateDer: Buffer): Buffer | null {
  const value = findCertificateExtension(certificateDer, APPLE_NONCE_OID);
  if (!value) return null;
  const sequence = readTlv(value);
  const tagged = children(sequence).find((child) => child.tag === 0xa1);
  if (!tagged) return null;
  const [octet] = children(tagged);
  if (!octet || octet.tag !== 0x04) return null;
  return Buffer.from(octet.value);
}
