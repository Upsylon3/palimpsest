/** Chromium stores no value over 127 MB, and the record of a planet may be longer. */
const LONGEST = 64 * 2 ** 20;

/** What is stored of a packed record under one key after the other: at least one part. */
export function partsOf(packed: ArrayBuffer, longest = LONGEST): ArrayBuffer[] {
  if (packed.byteLength <= longest) return [packed];
  const parts: ArrayBuffer[] = [];
  for (let from = 0; from < packed.byteLength; from += longest)
    parts.push(packed.slice(from, from + longest));
  return parts;
}

export function joinedParts(parts: readonly ArrayBuffer[]): ArrayBuffer {
  if (parts.length === 1) return parts[0]!;
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(new Uint8Array(part), at);
    at += part.byteLength;
  }
  return whole.buffer;
}
