import { SaveError } from "./record";
import { fromUtf8, toUtf8 } from "./utf8";

const MARK = "palimpsest ";
const NEWLINE = 10;

/** The first line of a world file, and where the parts after it lie, in bytes from the file's start. */
export interface WorldFileHead {
  name: string;
  /** Its end is unknown in the files of 0.4, which hold nothing after the world. */
  world: { from: number; to?: number };
  details: { settlement: number; from: number; to: number }[];
}

/**
 * The bytes of a `.palimpsest` file: a line of text that says what it is, what the world is called
 * and how long each part is, then the world's record and the details of the settlements that were
 * opened, each packed with gzip by the caller.
 */
export function joinWorldFile(
  name: string,
  world: Uint8Array,
  details: readonly { settlement: number; packed: Uint8Array }[] = [],
): Uint8Array<ArrayBuffer> {
  const head = {
    name,
    world: world.length,
    details: details.map((d) => [d.settlement, d.packed.length]),
  };
  const parts = [
    toUtf8(`${MARK}${JSON.stringify(head)}\n`),
    world,
    ...details.map((d) => d.packed),
  ];
  const file = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    file.set(part, at);
    at += part.length;
  }
  return file;
}

/** Reads the first line of a world file from its first bytes. Throws a `SaveError` for any other file. */
export function readWorldFileHead(file: Uint8Array): WorldFileHead {
  const end = file.indexOf(NEWLINE);
  const line = fromUtf8(file.subarray(0, Math.max(end, 0)));
  try {
    if (!line.startsWith(MARK)) throw new SyntaxError("no mark");
    const head = JSON.parse(line.slice(MARK.length)) as {
      name: unknown;
      world?: number;
      details?: [number, number][];
    };
    const from = end + 1;
    if (head.world === undefined) return { name: String(head.name), world: { from }, details: [] };
    let at = from + head.world;
    const details = (head.details ?? []).map(([settlement, size]) => {
      const part = { settlement, from: at, to: at + size };
      at += size;
      return part;
    });
    return { name: String(head.name), world: { from, to: from + head.world }, details };
  } catch (error) {
    throw new SaveError("foreign", error);
  }
}
