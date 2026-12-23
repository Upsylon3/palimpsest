import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { splitWorldFile } from "../../src/save/file";
import { SAVE_FORMAT } from "../../src/save/migrations";
import { SaveError, decodeWorld } from "../../src/save/record";
import { findStories } from "../../src/stories/find";
import { describeCause, describePlain } from "../../src/text/describe";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";

const HOW = "CONTRIBUTING.md, “Changing what a world holds”, says what to do";

/** A world saved when `format` was the newest. */
function savedIn(format: number): World {
  const name = `format-${format}.palimpsest`;
  const path = fileURLToPath(new URL(`../fixtures/worlds/${name}`, import.meta.url));
  if (!existsSync(path)) throw new Error(`test/fixtures/worlds has no ${name}: ${HOW}`);
  return decodeWorld(gunzipSync(splitWorldFile(readFileSync(path)).packed));
}

/**
 * What the values at each place of some worlds ("world.society.history.wars[].goal") have in
 * common: the types they take and, for records, the fields that none of them lacks.
 */
function shapeOf(worlds: World[]): Map<string, { types: Set<string>; fields: Set<string> }> {
  const shape = new Map<string, { types: Set<string>; fields: Set<string> }>();
  const visit = (value: unknown, place: string): void => {
    const type = Object.prototype.toString.call(value).slice(8, -1);
    // A spelling is keyed by the sounds its language has, not by fields.
    const isRecord = type === "Object" && !place.endsWith(".spelling");
    const fields = isRecord ? Object.keys(value as object) : [];
    const at = shape.get(place);
    if (at === undefined) {
      shape.set(place, { types: new Set([type]), fields: new Set(fields) });
    } else {
      at.types.add(type);
      for (const f of at.fields) if (!fields.includes(f)) at.fields.delete(f);
    }
    if (type === "Array") for (const item of value as unknown[]) visit(item, `${place}[]`);
    for (const f of fields) visit((value as Record<string, unknown>)[f], `${place}.${f}`);
  };
  for (const world of worlds) visit(world, "world");
  return shape;
}

describe("worlds saved in every format so far", () => {
  const today = shapeOf(
    ["fen", "loam"].map((seed) => generateWorld({ seed, size: "tiny", historyYears: 800 })),
  );

  it.each(Array.from({ length: SAVE_FORMAT }, (_, i) => i + 1))(
    "a world of format %i has everything the code expects, and its history can be told",
    (format) => {
      const world = savedIn(format);
      const wrong: string[] = [];
      for (const [place, { types, fields }] of shapeOf([world])) {
        const expected = today.get(place);
        if (expected === undefined) continue;
        for (const f of expected.fields) if (!fields.has(f)) wrong.push(`${place}.${f} is missing`);
        for (const t of types) if (!expected.types.has(t)) wrong.push(`${place} can be ${t}`);
      }
      expect(wrong, `The code no longer fits a world of format ${format}: ${HOW}`).toEqual([]);

      for (const e of world.society.history.events) {
        expect(describePlain(world, e)).toMatch(/^\S.*\.$/);
        for (const c of e.causes) expect(describeCause(world, c, e.year, e.id)).not.toEqual([]);
      }
      expect(findStories(world).findings.length).toBeGreaterThan(0);
    },
  );

  it("knows a file that is not a world", () => {
    const read = (bytes: Uint8Array) => () => splitWorldFile(bytes);
    const foreign = new SaveError("foreign");
    expect(read(new Uint8Array(0))).toThrow(foreign);
    expect(read(new TextEncoder().encode("Dear diary,\nnothing happened."))).toThrow(foreign);
    expect(read(new TextEncoder().encode("palimpsest {not json}\n"))).toThrow(foreign);
  });
});
