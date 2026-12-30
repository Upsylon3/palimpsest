/**
 * A piece of a value that is sent bit by bit: what lies at `path` in it, or (`isMore`) the next
 * items of the list there.
 */
export interface Part {
  path: readonly string[];
  value: unknown;
  isMore: boolean;
}

/** So many items of a list are copied in a few ms. */
const ITEMS = 2048;

const isRecord = (value: unknown): value is object =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  !ArrayBuffer.isView(value);

/** A value of records, lists and typed arrays in parts that are each copied in a few ms. */
export function* inParts(value: object, path: readonly string[]): Generator<Part, void> {
  yield { path, value: {}, isMore: false };
  for (const [key, inner] of Object.entries(value)) {
    const at = [...path, key];
    if (Array.isArray(inner)) {
      for (let i = 0; i === 0 || i < inner.length; i += ITEMS)
        yield { path: at, value: inner.slice(i, i + ITEMS), isMore: i > 0 };
    } else if (isRecord(inner)) yield* inParts(inner, at);
    else yield { path: at, value: inner, isMore: false };
  }
}

/** Puts a part where it belongs. They come in the order in which `inParts` gives them. */
export function putPart(whole: object, { path, value, isMore }: Part): void {
  let at = whole as Record<string, unknown>;
  for (const key of path.slice(0, -1)) at = at[key] as Record<string, unknown>;
  const last = path.at(-1)!;
  if (isMore) (at[last] as unknown[]).push(...(value as unknown[]));
  else at[last] = value;
}
