import type { World } from "../world/types";
import { MIGRATIONS, SAVE_FORMAT } from "./migrations";

// Browsers, workers and Node all have these two, but not the ES2022 library the core is typed with.
declare const TextEncoder: new () => { encode(text: string): Uint8Array<ArrayBuffer> };
declare const TextDecoder: new () => { decode(bytes: Uint8Array): string };

/** Why saved bytes give no world: they never were one, they are damaged, or a newer version wrote them. */
export type SaveProblem = "foreign" | "damaged" | "newer";

export class SaveError extends Error {
  constructor(readonly problem: SaveProblem) {
    super(`The saved world cannot be read: ${problem}`);
    this.name = "SaveError";
  }
}

const ARRAYS = {
  Int8Array,
  Uint8Array,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
};

/** What stands in the text for a number array: its type and its length. */
interface Marker {
  $: keyof typeof ARRAYS;
  n: number;
}

/** Bytes before the text: the format and the text's length, each a 32-bit whole number. */
const HEAD = 8;

/**
 * The whole world as bytes: the format, the length of the text, the world as JSON text with a
 * marker for each number array, then those arrays' bytes in the order of their markers. Everything
 * is little-endian, as the arrays are on every machine a browser runs on.
 */
export function encodeWorld(world: World): Uint8Array<ArrayBuffer> {
  const arrays: ArrayBufferView[] = [];
  const json = JSON.stringify(world, (_key, value: unknown) => {
    if (!ArrayBuffer.isView(value)) return value;
    arrays.push(value);
    return { $: value.constructor.name, n: (value as Uint8Array).length };
  });
  const text = new TextEncoder().encode(json);
  const size = arrays.reduce((sum, a) => sum + a.byteLength, HEAD + text.length);
  const record = new Uint8Array(size);
  const head = new DataView(record.buffer);
  head.setUint32(0, SAVE_FORMAT, true);
  head.setUint32(4, text.length, true);
  record.set(text, HEAD);
  let at = HEAD + text.length;
  for (const a of arrays) {
    record.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at);
    at += a.byteLength;
  }
  return record;
}

/** The world as it was written, before any migration. Throws when the bytes do not hold together. */
function readWorld(record: Uint8Array, textLength: number): Record<string, unknown> {
  let at = HEAD + textLength;
  const text = new TextDecoder().decode(record.subarray(HEAD, at));
  // Each array gets a buffer of its own, as in a new world: the page hands some of them on.
  const take = ({ $, n }: Marker): ArrayBufferView => {
    const end = at + n * ARRAYS[$].BYTES_PER_ELEMENT;
    if (end > record.length) throw new RangeError("the record ends early");
    const array = new ARRAYS[$](record.slice(at, end).buffer);
    at = end;
    return array;
  };
  const restore = (value: unknown): unknown => {
    if (typeof value !== "object" || value === null) return value;
    if (!Array.isArray(value) && "$" in value) return take(value as Marker);
    const holder = value as Record<string, unknown>;
    for (const key of Object.keys(holder)) holder[key] = restore(holder[key]);
    return holder;
  };
  return restore(JSON.parse(text)) as Record<string, unknown>;
}

/** The world of a record, brought up to today's format. Throws a `SaveError` when it gives none. */
export function decodeWorld(record: Uint8Array): World {
  const head = new DataView(record.buffer, record.byteOffset, record.byteLength);
  const format = record.length < HEAD ? 0 : head.getUint32(0, true);
  if (format < 1) throw new SaveError("damaged");
  if (format > SAVE_FORMAT) throw new SaveError("newer");
  let world: Record<string, unknown>;
  try {
    world = readWorld(record, head.getUint32(4, true));
  } catch {
    throw new SaveError("damaged");
  }
  for (const migrate of MIGRATIONS.slice(format - 1)) world = migrate(world);
  return world as unknown as World;
}
