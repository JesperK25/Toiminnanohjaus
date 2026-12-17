// Verifies DemoShift webhook signatures:
//
//   X-DemoShift-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>
//
// * The signature covers the RAW body: verify before parsing, never a re-serialised object.
// * The timestamp is signed too, and a request older than 5 minutes is refused, so a captured
//   request cannot be replayed later. (A replay inside that window only repeats an event id,
//   which the database ignores.)
// * Several v1 values are accepted, so the provider can rotate the secret without downtime.
// * crypto.subtle.verify compares in constant time.

export const SIGNATURE_TOLERANCE_SECONDS = 300;

function hexToBytes(value: string): Uint8Array {
  const bytes = new Uint8Array(value.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(value.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

export async function verifySignature(
  secret: string,
  header: string | null,
  rawBody: string,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!header || secret === '') return false;

  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key === 't' && /^\d{1,12}$/.test(value)) timestamp = Number(value);
    if (key === 'v1' && /^[0-9a-f]{64}$/.test(value)) signatures.push(value);
  }
  if (timestamp === null || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const data = encoder.encode(`${timestamp}.${rawBody}`);
  for (const signature of signatures) {
    if (await crypto.subtle.verify('HMAC', key, hexToBytes(signature), data)) return true;
  }
  return false;
}
