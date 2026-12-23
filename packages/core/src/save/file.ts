import { SaveError } from "./record";
import { fromUtf8, toUtf8 } from "./utf8";

const MARK = "palimpsest ";
const NEWLINE = 10;

/**
 * The bytes of a `.palimpsest` file: a line of text that says what it is and what the world is
 * called, then the world's record, packed with gzip by the caller.
 */
export function joinWorldFile(name: string, packed: Uint8Array): Uint8Array<ArrayBuffer> {
  const line = toUtf8(`${MARK}${JSON.stringify({ name })}\n`);
  const file = new Uint8Array(line.length + packed.length);
  file.set(line);
  file.set(packed, line.length);
  return file;
}

/** The name and the packed record of a world file. Throws a `SaveError` for any other file. */
export function splitWorldFile(file: Uint8Array): { name: string; packed: Uint8Array } {
  const end = file.indexOf(NEWLINE);
  const line = fromUtf8(file.subarray(0, Math.max(end, 0)));
  try {
    if (!line.startsWith(MARK)) throw new SyntaxError("no mark");
    const { name } = JSON.parse(line.slice(MARK.length)) as { name: unknown };
    return { name: String(name), packed: file.subarray(end + 1) };
  } catch (error) {
    throw new SaveError("foreign", error);
  }
}
