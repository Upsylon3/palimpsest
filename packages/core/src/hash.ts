/**
 * Hashing for seeds and world digests. Everything here uses 32-bit integer
 * arithmetic only, so the results are identical in every JavaScript engine.
 */

/** cyrb128 over UTF-16 code units: four unsigned 32-bit words. */
export function hashString128(s: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < s.length; i++) {
    const k = s.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

export const TWO_32 = 4294967296;

const TAG_STRING = 1;
const TAG_NUMBER = 2;
const TAG_DATA_VIEW = 3;
const TAG_INT8 = 4;
const TAG_UINT8 = 5;
const TAG_UINT8_CLAMPED = 6;
const TAG_INT16 = 7;
const TAG_UINT16 = 8;
const TAG_INT32 = 9;
const TAG_UINT32 = 10;
const TAG_FLOAT32 = 11;
const TAG_FLOAT64 = 12;
const TAG_BIGINT64 = 13;
const TAG_BIGUINT64 = 14;

function tagOf(view: ArrayBufferView): number {
  if (view instanceof DataView) return TAG_DATA_VIEW;
  if (view instanceof Int8Array) return TAG_INT8;
  if (view instanceof Uint8Array) return TAG_UINT8;
  if (view instanceof Uint8ClampedArray) return TAG_UINT8_CLAMPED;
  if (view instanceof Int16Array) return TAG_INT16;
  if (view instanceof Uint16Array) return TAG_UINT16;
  if (view instanceof Int32Array) return TAG_INT32;
  if (view instanceof Uint32Array) return TAG_UINT32;
  if (view instanceof Float32Array) return TAG_FLOAT32;
  if (view instanceof Float64Array) return TAG_FLOAT64;
  if (view instanceof BigInt64Array) return TAG_BIGINT64;
  if (view instanceof BigUint64Array) return TAG_BIGUINT64;
  throw new TypeError("Hasher: unsupported ArrayBufferView");
}

function rotl(x: number, r: number): number {
  return (x << r) | (x >>> (32 - r));
}

function fmix(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h;
}

const scratch = new DataView(new ArrayBuffer(8));

/**
 * Order-sensitive hasher producing a 128-bit digest (32 lowercase hex characters).
 *
 * Two independent 64-bit lanes are mixed with murmur3-style 32-bit steps. Every
 * `update` feeds a type tag, a length, then the data as little-endian 32-bit
 * words (a final partial word is zero-padded), so update boundaries and value
 * kinds both change the digest. A typed array or DataView is hashed over its own
 * window only, so a subarray hashes like an equal standalone array. Float arrays
 * are hashed by their raw bytes: NaNs with different payloads hash differently
 * (a generated world holds no NaN).
 */
export class Hasher {
  // Lane 1 is (a1, b1), lane 2 is (a2, b2).
  private a1 = 0x243f6a88;
  private b1 = 0x85a308d3;
  private a2 = 0x13198a2e;
  private b2 = 0x03707344;
  private words = 0;

  update(value: string | number | ArrayBufferView): this {
    if (typeof value === "string") {
      const bytes = new DataView(new ArrayBuffer(value.length * 2));
      for (let i = 0; i < value.length; i++) bytes.setUint16(i * 2, value.charCodeAt(i), true);
      this.feedBlock(TAG_STRING, value.length, bytes);
    } else if (typeof value === "number") {
      if (Number.isNaN(value)) {
        scratch.setUint32(0, 0, true);
        scratch.setUint32(4, 0x7ff80000, true);
      } else {
        scratch.setFloat64(0, value, true);
      }
      this.feedBlock(TAG_NUMBER, 8, scratch);
    } else {
      const bytes = new DataView(value.buffer, value.byteOffset, value.byteLength);
      this.feedBlock(tagOf(value), value.byteLength, bytes);
    }
    return this;
  }

  /** Returns the digest of everything fed so far without changing the state. */
  digest(): string {
    let a1 = this.a1 ^ this.words;
    let b1 = this.b1;
    let a2 = this.a2 ^ this.words;
    let b2 = this.b2;
    a1 = (a1 + b2) | 0;
    b1 = (b1 + a2) | 0;
    a2 = (a2 + b1) | 0;
    b2 = (b2 + a1) | 0;
    a1 = fmix(a1);
    b1 = fmix(b1);
    a2 = fmix(a2);
    b2 = fmix(b2);
    a1 = (a1 + b2) | 0;
    b1 = (b1 + a2) | 0;
    a2 = (a2 + b1) | 0;
    b2 = (b2 + a1) | 0;
    return hex32(a1) + hex32(b1) + hex32(a2) + hex32(b2);
  }

  private feedBlock(tag: number, length: number, data: DataView): void {
    this.feedWord(tag);
    this.feedWord(length >>> 0);
    this.feedWord(Math.floor(length / TWO_32));
    const size = data.byteLength;
    const whole = size - (size % 4);
    for (let i = 0; i < whole; i += 4) this.feedWord(data.getUint32(i, true));
    if (whole < size) {
      let tail = 0;
      for (let i = size - 1; i >= whole; i--) tail = (tail << 8) | data.getUint8(i);
      this.feedWord(tail >>> 0);
    }
  }

  private feedWord(k: number): void {
    let k1 = Math.imul(k, 0xcc9e2d51);
    k1 = Math.imul(rotl(k1, 15), 0x1b873593);
    let k2 = Math.imul(k, 0x9e3779b1);
    k2 = Math.imul(rotl(k2, 16), 0x85ebca77);

    this.a1 ^= k1;
    this.a1 = (Math.imul(rotl(this.a1, 13), 5) + 0xe6546b64) | 0;
    this.b1 = (Math.imul(rotl(this.b1 ^ this.a1, 17), 0x85ebca6b) + k1) | 0;

    this.a2 ^= k2;
    this.a2 = (Math.imul(rotl(this.a2, 11), 5) + 0x52dce729) | 0;
    this.b2 = (Math.imul(rotl(this.b2 ^ this.a2, 19), 0xc2b2ae35) + k2) | 0;

    this.words = (this.words + 1) | 0;
  }
}

/** `x` as an unsigned 32-bit word, in 8 hex digits. */
export function hex32(x: number): string {
  return (x >>> 0).toString(16).padStart(8, "0");
}
