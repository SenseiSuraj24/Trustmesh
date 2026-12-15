// Browser-side verification: the page re-derives the evidence tag with SHA3-256 and checks the ML-DSA-65 signatures itself.
import { sha3_256 } from '@noble/hashes/sha3.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

export const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const unhex = (s: string) => { const o = new Uint8Array(s.length / 2); for (let i = 0; i < o.length; i++) o[i] = parseInt(s.substr(i * 2, 2), 16); return o; };
/** The RTL prints registers as big-endian hex of a little-endian-packed value; this returns the byte-stream order the hash saw. */
export const leBytes = (h: string) => { const be = unhex(h); return be.reverse(); };
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };

/** tag = SHA3-256(key[32] || nonce[16] || id[4 LE] || measurement[32]) */
export function macTag(key: Uint8Array, nonce: Uint8Array, tile: number, measurement: Uint8Array): Uint8Array {
  return sha3_256(cat(key, nonce, new Uint8Array([tile & 255, 0, 0, 0]), measurement));
}
export function verifyMl(publicKeyHex: string, message: string, signatureHex: string): boolean {
  try { return ml_dsa65.verify(unhex(signatureHex), new TextEncoder().encode(message), unhex(publicKeyHex)); } catch { return false; }
}
export const sha3hex = (s: Uint8Array) => hex(sha3_256(s));
