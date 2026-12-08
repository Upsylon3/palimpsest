/** Every distinct ArrayBuffer reachable from `value` (typed arrays and views included), each once. */
export function transferablesOf(value: unknown): Transferable[] {
  const buffers = new Set<ArrayBuffer>();
  const seen = new Set<object>();
  const stack: unknown[] = [value];
  while (stack.length > 0) {
    const v = stack.pop();
    if (typeof v !== "object" || v === null || seen.has(v)) continue;
    seen.add(v);
    if (v instanceof ArrayBuffer) {
      buffers.add(v);
    } else if (ArrayBuffer.isView(v)) {
      if (v.buffer instanceof ArrayBuffer) buffers.add(v.buffer);
    } else if (Array.isArray(v)) {
      for (const item of v) stack.push(item);
    } else {
      for (const key of Object.keys(v)) stack.push((v as Record<string, unknown>)[key]);
    }
  }
  return [...buffers];
}

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
/** 252 = 7 × 36: bytes at or above it are rejected so every character is equally likely. */
const LIMIT = 252;

/** A fresh 10-character seed of [0-9a-z]. */
export function newSeed(): string {
  let seed = "";
  const bytes = new Uint8Array(16);
  while (seed.length < 10) {
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      if (b < LIMIT && seed.length < 10) seed += ALPHABET[b % 36]!;
    }
  }
  return seed;
}
