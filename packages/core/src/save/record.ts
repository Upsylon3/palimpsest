import { EventList } from "../history/events";
import type { Character } from "../history/types";
import { PackedList, type PackedData } from "../list/packed-list";
import type { World } from "../world/types";
import { MIGRATIONS, SAVE_FORMAT, type Migration } from "./migrations";
import { fromUtf8, toUtf8 } from "./utf8";

/** Why saved bytes give no world: they never were one, they are damaged, or a newer version wrote them. */
export type SaveProblem = "foreign" | "damaged" | "newer";

export class SaveError extends Error {
  constructor(
    readonly problem: SaveProblem,
    cause?: unknown,
  ) {
    super(`The saved world cannot be read: ${problem}`, { cause });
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

/** The whole world as bytes. */
export const encodeWorld = (world: World): Uint8Array<ArrayBuffer> => encode(world, SAVE_FORMAT);

/**
 * A value as bytes: the format, the length of the text, the value as JSON text with a marker for
 * each number array, then those arrays' bytes in the order of their markers. Everything is
 * little-endian, as the arrays are on every machine a browser runs on.
 */
export function encode(value: object, format: number): Uint8Array<ArrayBuffer> {
  const arrays: ArrayBufferView[] = [];
  const json = JSON.stringify(value, (_key, value: unknown) => {
    if (!ArrayBuffer.isView(value)) return value;
    arrays.push(value);
    return { $: value.constructor.name, n: (value as Uint8Array).length };
  });
  const text = toUtf8(json);
  const size = arrays.reduce((sum, a) => sum + a.byteLength, HEAD + text.length);
  const record = new Uint8Array(size);
  const head = new DataView(record.buffer);
  head.setUint32(0, format, true);
  head.setUint32(4, text.length, true);
  record.set(text, HEAD);
  let at = HEAD + text.length;
  for (const a of arrays) {
    record.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at);
    at += a.byteLength;
  }
  return record;
}

/** The value as it was written, before any migration. Throws when the bytes do not hold together. */
function readValue(record: Uint8Array, textLength: number): Record<string, unknown> {
  let at = HEAD + textLength;
  const text = fromUtf8(record.subarray(HEAD, at));
  // Each array gets a buffer of its own, as in a new world: the page hands some of them on.
  // (Not `record.slice`: that of Node's `Buffer` does not copy.)
  const take = ({ $, n }: Marker): ArrayBufferView => {
    const end = at + n * ARRAYS[$].BYTES_PER_ELEMENT;
    if (end > record.length) throw new RangeError("the record ends early");
    const array = new ARRAYS[$](new Uint8Array(record.subarray(at, end)).buffer);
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

/**
 * A world from another thread or out of a file, whose lists can be read again: only what they hold
 * makes the journey, not their methods.
 */
export function withLists(world: World): World {
  const { history } = world.society;
  const events = new EventList(history.events as unknown as PackedData);
  const characters = new PackedList<Character>(history.characters as unknown as PackedData);
  return { ...world, society: { ...world.society, history: { ...history, events, characters } } };
}

/** The world of a record, brought up to today's format. Throws a `SaveError` when it gives none. */
export const decodeWorld = (record: Uint8Array): World =>
  withLists(decode(record, MIGRATIONS) as unknown as World);

/** What `encode` wrote, brought up to today's format by those of the migrations it still needs. */
export function decode(
  record: Uint8Array,
  migrations: readonly Migration[],
): Record<string, unknown> {
  const head = new DataView(record.buffer, record.byteOffset, record.byteLength);
  const format = record.length < HEAD ? 0 : head.getUint32(0, true);
  if (format < 1) throw new SaveError("damaged");
  if (format > migrations.length + 1) throw new SaveError("newer");
  let value: Record<string, unknown>;
  try {
    value = readValue(record, head.getUint32(4, true));
  } catch (error) {
    throw new SaveError("damaged", error);
  }
  for (const migrate of migrations.slice(format - 1)) value = migrate(value);
  return value;
}
