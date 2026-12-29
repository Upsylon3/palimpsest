import { Listed } from "./list";

/*
 * Records as plain numbers. A long history has a hundred thousand events and nearly as many
 * characters. As objects they take most of a world's memory, and they are copied one by one on
 * their way to another thread; as numbers they take a tenth and are moved in one go. A record
 * becomes an object only when somebody asks for it, so every read gives a new one: compare the
 * ids of records, never the records.
 *
 * In `pool` a record is the number of its shape and then its fields, one after the other. A field
 * is written by its kind:
 *
 *   i  a whole number of 32 bits: itself
 *   f  any other number: its place in `fractions`
 *   b  true or false: 1 or 0
 *   s  a string: its place in `strings`
 *   o  a record
 *   u  undefined, and n null: nothing
 *
 * and I, S and O are lists of those: how many there are, then each. An empty list is an I.
 */

/** A sort of record: the names of its fields, and one letter for the kind of each. */
interface Shape {
  keys: string[];
  kinds: string;
}

/** What a list is made of. All of it can go to another thread or into a file as it is. */
export interface PackedData {
  pool: Int32Array;
  /** Where each record begins in `pool`. */
  start: Uint32Array;
  shapes: Shape[];
  strings: string[];
  fractions: Float64Array;
}

/** What records are read from: a finished list, or one that is being written. */
export type Source = Omit<PackedData, "fractions"> & { fractions: ArrayLike<number> };
type Fields = Record<string, unknown>;

/** The kinds of list, by the kind of what they hold, and back. */
const LISTS: Readonly<Record<string, string>> = { i: "I", s: "S", o: "O" };
const HELD: Readonly<Record<string, string>> = { I: "i", S: "s", O: "o" };

/** The letter for a value, undefined for what cannot be given back as it was. */
function kindOf(value: unknown): string | undefined {
  switch (typeof value) {
    case "number":
      return Object.is(value | 0, value) ? "i" : "f";
    case "boolean":
      return "b";
    case "string":
      return "s";
    case "undefined":
      return "u";
    case "object":
      if (value === null) return "n";
      if (Array.isArray(value)) return kindOfList(value);
      return Object.getPrototypeOf(value) === Object.prototype ? "o" : undefined;
    default:
      return undefined;
  }
}

function kindOfList(values: readonly unknown[]): string | undefined {
  if (values.length === 0) return "I";
  const kind = kindOf(values[0]);
  for (let i = 1; i < values.length; i++) if (kindOf(values[i]) !== kind) return undefined;
  return kind === undefined ? undefined : LISTS[kind];
}

/** Writes records down one after the other. What is written can be read at once. */
export class ListWriter implements Source {
  /** This and `start` are longer than what is written. */
  pool = new Int32Array(1 << 12);
  start = new Uint32Array(1 << 8);
  readonly shapes: Shape[] = [];
  readonly strings: string[] = [];
  readonly fractions: number[] = [];
  length = 0;
  private used = 0;
  private readonly shapeIds = new Map<string, number>();
  private readonly stringIds = new Map<string, number>();

  /** Throws on a field that could not be given back as it was. */
  add(record: object): void {
    if (this.length === this.start.length) {
      const longer = new Uint32Array(Math.ceil(this.length * 1.3));
      longer.set(this.start);
      this.start = longer;
    }
    this.start[this.length++] = this.used;
    this.write(record as Fields);
  }

  finish(): PackedData {
    return {
      pool: this.pool.slice(0, this.used),
      start: this.start.slice(0, this.length),
      shapes: this.shapes,
      strings: this.strings,
      fractions: Float64Array.from(this.fractions),
    };
  }

  private write(record: Fields): void {
    const keys = Object.keys(record);
    let kinds = "";
    for (const key of keys) {
      const kind = kindOf(record[key]);
      if (kind === undefined) throw new Error(`${key} cannot be packed`);
      kinds += kind;
    }
    const name = `${kinds} ${keys.join()}`;
    let shape = this.shapeIds.get(name);
    if (shape === undefined) {
      shape = this.shapes.push({ keys, kinds }) - 1;
      this.shapeIds.set(name, shape);
    }
    this.put(shape);
    for (let k = 0; k < keys.length; k++) this.writeValue(kinds[k]!, record[keys[k]!]);
  }

  private writeValue(kind: string, value: unknown): void {
    switch (kind) {
      case "i":
        return this.put(value as number);
      case "f":
        return this.put(this.fractions.push(value as number) - 1);
      case "b":
        return this.put(value === true ? 1 : 0);
      case "s":
        return this.put(this.stringId(value as string));
      case "o":
        return this.write(value as Fields);
      case "I":
      case "S":
      case "O": {
        const values = value as readonly unknown[];
        this.put(values.length);
        for (const x of values) this.writeValue(HELD[kind]!, x);
      }
    }
  }

  private stringId(value: string): number {
    let id = this.stringIds.get(value);
    if (id === undefined) {
      id = this.strings.push(value) - 1;
      this.stringIds.set(value, id);
    }
    return id;
  }

  private put(value: number): void {
    if (this.used === this.pool.length) {
      const longer = new Int32Array(Math.ceil(this.used * 1.3));
      longer.set(this.pool);
      this.pool = longer;
    }
    this.pool[this.used++] = value;
  }
}

/** Where in the pool the next number is read: a record is read in many calls, all in a row. */
let at = 0;

/** Record `i` of a list or of a writer that has written it. */
export function recordOf(from: Source, i: number): object | undefined {
  const place = from.start[i];
  if (place === undefined) return undefined;
  at = place;
  return readRecord(from);
}

function readRecord(from: Source): Fields {
  const { keys, kinds } = from.shapes[from.pool[at++]!]!;
  const record: Fields = {};
  for (let k = 0; k < keys.length; k++) record[keys[k]!] = readValue(from, kinds[k]!);
  return record;
}

function readValue(from: Source, kind: string): unknown {
  switch (kind) {
    case "i":
      return from.pool[at++];
    case "f":
      return from.fractions[from.pool[at++]!];
    case "b":
      return from.pool[at++] === 1;
    case "s":
      return from.strings[from.pool[at++]!];
    case "o":
      return readRecord(from);
    case "n":
      return null;
    case "u":
      return undefined;
  }
  const values: unknown[] = [];
  const held = HELD[kind]!;
  for (let n = from.pool[at++]!; n > 0; n--) values.push(readValue(from, held));
  return values;
}

/** All `records` as numbers. */
export function pack(records: Iterable<object>): PackedData {
  const writer = new ListWriter();
  for (const record of records) writer.add(record);
  return writer.finish();
}

/** The list that `pack` wrote down, here or in another thread. */
export class PackedList<T extends object> extends Listed<T> implements PackedData {
  readonly pool: Int32Array;
  readonly start: Uint32Array;
  readonly shapes: Shape[];
  readonly strings: string[];
  readonly fractions: Float64Array;

  constructor({ pool, start, shapes, strings, fractions }: PackedData) {
    super();
    this.pool = pool;
    this.start = start;
    this.shapes = shapes;
    this.strings = strings;
    this.fractions = fractions;
  }

  get length(): number {
    return this.start.length;
  }

  get(i: number): T | undefined {
    return recordOf(this, i) as T | undefined;
  }
}
