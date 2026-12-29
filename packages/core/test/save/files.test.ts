import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { stateAt } from "../../src/history/state";
import { provinceWealth } from "../../src/history/wealth";
import { PackedList } from "../../src/list/packed-list";
import { createDetails, type Details } from "../../src/plan/details";
import { decodeDetails, encodeDetails } from "../../src/save/details";
import { joinWorldFile, readWorldFileHead } from "../../src/save/file";
import {
  OLDEST_FORMAT,
  SAVE_FORMAT,
  SaveError,
  decodeWorld,
  encodeWorld,
} from "../../src/save/record";
import { findStories } from "../../src/stories/find";
import { describeCause, describePlain } from "../../src/text/describe";
import { tellLegends } from "../../src/text/legends";
import { GENERATOR_VERSION } from "../../src/version";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";

const HOW = "CONTRIBUTING.md, “Changing what a world holds”, says what to do";

/** The formats that still open, up to today's. */
const FORMATS = Array.from(
  { length: SAVE_FORMAT - OLDEST_FORMAT + 1 },
  (_, i) => OLDEST_FORMAT + i,
);

/** The world kept in a format, and what was made of the settlements opened in it. */
function keptWorld(format: number): { world: World; details: Details[] } {
  // While a version is being made its format still grows: a file of it is kept once it is done.
  if (format === SAVE_FORMAT && GENERATOR_VERSION.endsWith("-dev")) {
    const world = generateWorld({ seed: "fen", size: "tiny", historyYears: 800 });
    const opened = [13, 35].map((id) => decodeDetails(encodeDetails(createDetails(world, id))));
    return { world: decodeWorld(encodeWorld(world)), details: opened };
  }
  const name = `format-${format}.palimpsest`;
  const path = fileURLToPath(new URL(`../fixtures/worlds/${name}`, import.meta.url));
  if (!existsSync(path)) throw new Error(`test/fixtures/worlds has no ${name}: ${HOW}`);
  const file = readFileSync(path);
  const head = readWorldFileHead(file);
  const part = ({ from, to }: { from: number; to?: number }) => gunzipSync(file.subarray(from, to));
  return {
    world: decodeWorld(part(head.world)),
    details: head.details.map((d) => decodeDetails(part(d))),
  };
}

type Shape = Map<string, { types: Set<string>; fields: Set<string> }>;

/**
 * What the values at each place of some worlds ("world.society.history.wars[].goal") have in
 * common: the types they take and, for records, the fields that none of them lacks.
 */
function shapeOf(name: string, all: unknown[]): Shape {
  const shape: Shape = new Map();
  const visit = (given: unknown, place: string): void => {
    const value = given instanceof PackedList ? [...given] : given;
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
  for (const one of all) visit(one, name);
  return shape;
}

/** What `old` lacks, and what it has that is no longer known, against the shape of new ones. */
function changes(old: Shape, today: Shape): string[] {
  const wrong: string[] = [];
  for (const [place, { types, fields }] of old) {
    const expected = today.get(place);
    if (expected === undefined) continue;
    for (const f of expected.fields) if (!fields.has(f)) wrong.push(`${place}.${f} is missing`);
    for (const t of types) if (!expected.types.has(t)) wrong.push(`${place} can be ${t}`);
  }
  return wrong;
}

describe("a world file", () => {
  const worlds = ["fen", "loam", "silt"].map((seed) =>
    generateWorld({ seed, size: "tiny", historyYears: 800 }),
  );
  const today = shapeOf("world", worlds);
  const settlements = worlds
    .slice(0, 2)
    .flatMap((w) => [10, 13, 20, 35].map((id) => createDetails(w, id)));
  const detailsToday = shapeOf("details", settlements);

  it.each(FORMATS)("of format %i has all that the code expects, and can be told", (format) => {
    const { world, details } = keptWorld(format);
    const wrong = [
      ...changes(shapeOf("world", [world]), today),
      ...changes(shapeOf("details", details), detailsToday),
    ];
    expect(wrong, `The code no longer fits a world of format ${format}: ${HOW}`).toEqual([]);
    for (const { plan, families, legends } of details) {
      expect(tellLegends(world, plan, families, legends).length).toBeGreaterThan(0);
    }

    for (const e of world.society.history.events) {
      expect(describePlain(world, e)).toMatch(/^\S.*\.$/);
      for (const c of e.causes) expect(describeCause(world, c, e.year, e.id)).not.toEqual([]);
    }
    expect(findStories(world).findings.length).toBeGreaterThan(0);
    const { total } = provinceWealth(world, stateAt(world.society.history, 400));
    expect(total.every(Number.isFinite)).toBe(true);
  });

  it("takes the settlements that were opened along, as they were", () => {
    const world = generateWorld({ seed: "details", size: "tiny" });
    const details = [0, 7].map((settlement) => {
      const packed = encodeDetails(createDetails(world, settlement));
      return { settlement, packed };
    });
    const file = joinWorldFile("Uztuli", new Uint8Array(5).fill(1), details);
    const head = readWorldFileHead(file);
    expect(head.name).toBe("Uztuli");
    expect([...file.subarray(head.world.from, head.world.to)]).toEqual([1, 1, 1, 1, 1]);
    expect(head.details.map((d) => d.settlement)).toEqual([0, 7]);
    const { from, to } = head.details[1]!;
    expect(decodeDetails(file.subarray(from, to))).toEqual(createDetails(world, 7));
  });

  it("reads the first line of a file of 0.4, which says only the name", () => {
    const old = new TextEncoder().encode('palimpsest {"name":"Old"}\nworld');
    expect(readWorldFileHead(old)).toEqual({ name: "Old", world: { from: 26 }, details: [] });
  });

  it("knows a file that is not a world", () => {
    const read = (bytes: Uint8Array) => () => readWorldFileHead(bytes);
    const foreign = new SaveError("foreign");
    expect(read(new Uint8Array(0))).toThrow(foreign);
    expect(read(new TextEncoder().encode("Dear diary,\nnothing happened."))).toThrow(foreign);
    expect(read(new TextEncoder().encode("palimpsest {not json}\n"))).toThrow(foreign);
  });
});
