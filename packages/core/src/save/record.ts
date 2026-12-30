import { cellLatitudes } from "../climate/latitude";
import { roundMeshOf, roundMeshToData } from "../geometry/round-mesh";
import { EventList } from "../history/events";
import type { Character } from "../history/types";
import { PackedList, type PackedData } from "../list/packed-list";
import type { World } from "../world/types";
import { fromUtf8, toUtf8 } from "./utf8";

/**
 * Counts the changes to what a world holds, and is written first in every save. It has nothing to
 * do with `GENERATOR_VERSION`: a new generator that fills the same fields leaves it as it is.
 */
export const SAVE_FORMAT = 9;

/** The oldest format that still opens. Worlds of format 8 (1.6) hold one count more, which nobody reads. */
export const OLDEST_FORMAT = 8;

/**
 * Why saved bytes give no world: they never were one, they are damaged, or a newer or an older
 * version wrote them.
 */
export type SaveProblem = "foreign" | "damaged" | "newer" | "older";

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

const PIECE = 1 << 20;

/**
 * The bytes of a world, 1 MB at a time: a record beside the world it is made of would take as much
 * memory again. Each piece lies where the last one lay, so it has to be used before the next is
 * asked for, and the world has to stay where it is until the last.
 */
export const piecesOf = (world: World): Generator<Uint8Array<ArrayBuffer>> =>
  piecesIn(recordedOf(world), SAVE_FORMAT);

/** The whole world as bytes. */
export const encodeWorld = (world: World): Uint8Array<ArrayBuffer> =>
  encode(recordedOf(world), SAVE_FORMAT);

/**
 * What is written of a world. The cells of a planet all follow from where their sites lie, and so
 * do their latitudes: the rest would be more than a third of its record.
 */
function recordedOf(world: World): object {
  const { mesh } = world.geography;
  if (mesh.kind === "flat") return world;
  const { kind, radius, spaceX, spaceY, spaceZ } = mesh;
  const sites = { kind, radius, spaceX, spaceY, spaceZ };
  return { ...world, geography: { ...world.geography, mesh: sites, latitude: undefined } };
}

/** The world of what was written, with its cells whole again. */
function worldOf(recorded: World): World {
  const { geography, settings } = recorded;
  if (geography.mesh.kind !== "round") return recorded;
  const mesh = roundMeshOf(geography.mesh);
  const latitude = cellLatitudes(mesh, settings);
  return { ...recorded, geography: { ...geography, mesh: roundMeshToData(mesh), latitude } };
}

/**
 * A value as bytes: the format, the length of the text, the value as JSON text with a marker for
 * each number array, then those arrays' bytes in the order of their markers. Everything is
 * little-endian, as the arrays are on every machine a browser runs on.
 */
export function encode(value: object, format: number): Uint8Array<ArrayBuffer> {
  const pieces = Array.from(piecesIn(value, format), (piece) => piece.slice());
  const record = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
  pieces.forEach((piece, i) => record.set(piece, i * PIECE));
  return record;
}

/** Those bytes in pieces of 1 MB, of which only the last is shorter. */
function* piecesIn(value: object, format: number): Generator<Uint8Array<ArrayBuffer>> {
  const arrays: ArrayBufferView[] = [];
  const json = JSON.stringify(value, (_key, value: unknown) => {
    if (!ArrayBuffer.isView(value)) return value;
    arrays.push(value);
    return { $: value.constructor.name, n: (value as Uint8Array).length };
  });
  const text = toUtf8(json);
  const head = new DataView(new ArrayBuffer(HEAD));
  head.setUint32(0, format, true);
  head.setUint32(4, text.length, true);

  const piece = new Uint8Array(PIECE);
  let used = 0;
  for (const { buffer, byteOffset, byteLength } of [head, text, ...arrays]) {
    for (let at = 0; at < byteLength;) {
      const n = Math.min(byteLength - at, PIECE - used);
      piece.set(new Uint8Array(buffer, byteOffset + at, n), used);
      at += n;
      used += n;
      if (used < PIECE) continue;
      yield piece;
      used = 0;
    }
  }
  yield piece.subarray(0, used);
}

/** The value as it was written. Throws when the bytes do not hold together. */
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
export function withLists<W extends World>(world: W): W {
  const { history } = world.society;
  const events = new EventList(history.events as unknown as PackedData);
  const characters = new PackedList<Character>(history.characters as unknown as PackedData);
  return { ...world, society: { ...world.society, history: { ...history, events, characters } } };
}

/** The world of a record. Throws a `SaveError` when it gives none. */
export function decodeWorld(record: Uint8Array): World {
  const recorded = decode(record, SAVE_FORMAT, OLDEST_FORMAT) as unknown as World;
  try {
    return withLists(worldOf(recorded));
  } catch (error) {
    throw new SaveError("damaged", error);
  }
}

/** What `encode` wrote. It must be of a format from `oldest` to the one that the code knows today. */
export function decode(record: Uint8Array, known: number, oldest = known): Record<string, unknown> {
  const head = new DataView(record.buffer, record.byteOffset, record.byteLength);
  const format = record.length < HEAD ? 0 : head.getUint32(0, true);
  if (format < 1) throw new SaveError("damaged");
  if (format > known) throw new SaveError("newer");
  if (format < oldest) throw new SaveError("older");
  try {
    return readValue(record, head.getUint32(4, true));
  } catch (error) {
    throw new SaveError("damaged", error);
  }
}
