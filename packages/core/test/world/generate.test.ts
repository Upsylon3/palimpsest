import { describe, expect, it } from "vitest";
import { GENERATOR_VERSION } from "../../src/version";
import { generateWorld } from "../../src/world/generate";
import { worldDigest } from "../../src/world/digest";
import { describePlain } from "../../src/text/describe";
import { STAGES, type ProgressEvent } from "../../src/world/types";

/**
 * The digest of tiny seed 'palimpsest-golden', per GENERATOR_VERSION. Add an entry when the
 * version is bumped; never edit an existing one (CONTRIBUTING.md).
 */
const GOLDEN: Record<string, string> = {
  "0.1.0": "48b6edc9efcd3b463bb3c7a3fe11b19e",
  "0.2.0": "a1db6203c05d10aae94f5459376d6c5d",
  "0.3.0-dev": "ce6f1b8212d203ee7127d5230918b121",
  "0.3.0": "487e71d96ac8ea62ec2430a4a541efda",
};

/**
 * The same for standard seed 'palimpsest-golden' with its default history, which has what a tiny
 * world lacks (wars, revolts, splits). Pinned from 0.2.0 on.
 */
const GOLDEN_STANDARD: Record<string, string> = {
  "0.2.0": "59a48f0206d7f6ece56787b5ba212dce",
  "0.3.0-dev": "d9fd9207ad5f4998ed2b0a979dabc551",
  "0.3.0": "0c036cc296831e720589e0b5037f3c83",
};

const seeds = (prefix: string, count: number): string[] =>
  Array.from({ length: count }, (_, i) => `${prefix}-${i}`);

describe("generateWorld", () => {
  it("generates the same digest twice and different digests for 30 seeds", () => {
    const first = worldDigest(generateWorld({ seed: "inv-0", size: "tiny" }));
    expect(worldDigest(generateWorld({ seed: "inv-0", size: "tiny" }))).toBe(first);
    const digests = new Set(
      seeds("inv", 30).map((seed) => worldDigest(generateWorld({ seed, size: "tiny" }))),
    );
    expect(digests.size).toBe(30);
  });

  it("keeps the golden digest for tiny seed 'palimpsest-golden'", () => {
    const golden = GOLDEN[GENERATOR_VERSION];
    if (golden === undefined) {
      throw new Error(
        `GENERATOR_VERSION ${GENERATOR_VERSION} has no golden digest: add an entry to GOLDEN for it.`,
      );
    }
    expect(worldDigest(generateWorld({ seed: "palimpsest-golden", size: "tiny" }))).toBe(golden);
  });

  it("keeps the golden digest for standard seed 'palimpsest-golden'", () => {
    const golden = GOLDEN_STANDARD[GENERATOR_VERSION];
    if (golden === undefined) {
      throw new Error(
        `GENERATOR_VERSION ${GENERATOR_VERSION} has no standard golden digest: add an entry to GOLDEN_STANDARD for it.`,
      );
    }
    const world = generateWorld({ seed: "palimpsest-golden", size: "standard" });
    expect(worldDigest(world)).toBe(golden);
  });

  it("changes the digest when any setting changes", () => {
    const base = worldDigest(generateWorld({ seed: "s", size: "tiny" }));
    expect(worldDigest(generateWorld({ seed: "s", size: "tiny", landFraction: 0.5 }))).not.toBe(
      base,
    );
  });

  it("gives the same digest after structuredClone", () => {
    const world = generateWorld({ seed: "clone", size: "tiny" });
    expect(worldDigest(structuredClone(world))).toBe(worldDigest(world));
    expect(world.generatorVersion).toBe(GENERATOR_VERSION);
  });

  it("marks isLand as dry land only", () => {
    const { geography: g } = generateWorld({ seed: "land", size: "tiny" });
    let land = 0;
    for (let c = 0; c < g.isLand.length; c++) {
      const want = g.elevation[c]! >= 0 && g.hydrology.lakeOf[c]! < 0 ? 1 : 0;
      expect(g.isLand[c]).toBe(want);
      land += want;
    }
    expect(land).toBeGreaterThan(0);
  });

  it("varies structurally: 20 tiny seeds give >= 3 distinct landmass counts and land fractions spanning >= 0.10", () => {
    const counts = new Set<number>();
    const fractions: number[] = [];
    for (const seed of seeds("var", 20)) {
      const w = generateWorld({ seed, size: "tiny" });
      counts.add(w.geography.landmasses.length);
      fractions.push(w.settings.landFraction);
    }
    expect(counts.size).toBeGreaterThanOrEqual(3);
    expect(Math.max(...fractions) - Math.min(...fractions)).toBeGreaterThanOrEqual(0.1);
  });

  it("reports each stage once, in order, with elevation previews after elevation and erosion", () => {
    const all: ProgressEvent[] = [];
    generateWorld({ seed: "progress", size: "tiny" }, (e) => all.push(e));
    // The history stage also reports every 10 years; those events carry a year.
    const events = all.filter((e) => e.year === undefined);
    expect(events.map((e) => e.stage)).toEqual([...STAGES]);
    events.forEach((e, i) => {
      expect(e.stageIndex).toBe(i);
      expect(e.stageCount).toBe(STAGES.length);
    });
    const withPreview = events.filter((e) => e.preview !== undefined).map((e) => e.stage);
    expect(withPreview).toEqual(["elevation", "erosion"]);
    for (const e of events) {
      if (e.preview) expect(e.preview.elevation.length).toBeGreaterThan(0);
    }
  });

  it("reports the history stage's progress every 10 years with the year and the length", () => {
    const all: ProgressEvent[] = [];
    generateWorld({ seed: "progress", size: "tiny", historyYears: 125 }, (e) => all.push(e));
    const yearly = all.filter((e) => e.year !== undefined);
    expect(yearly.map((e) => e.year)).toEqual(Array.from({ length: 12 }, (_, i) => (i + 1) * 10));
    for (const e of yearly) {
      expect(e.stage).toBe("history");
      expect(e.years).toBe(125);
      expect(e.stageIndex).toBe(STAGES.indexOf("history"));
    }
    expect(all[all.length - 1]!.year).toBeUndefined();
    expect(all[all.length - 1]!.stage).toBe("history");
  });

  it("adds ticker lines to the history reports without changing the world", () => {
    const all: ProgressEvent[] = [];
    const watched = generateWorld({ seed: "ticker", size: "tiny" }, (e) => all.push(e));
    const plain = generateWorld({ seed: "ticker", size: "tiny" });
    expect(worldDigest(watched)).toBe(worldDigest(plain));

    const yearly = all.filter((e) => e.year !== undefined);
    // Every ticker line words a notable event of the finished log.
    const lines = yearly.flatMap((e) => e.ticker ?? []);
    expect(lines.length).toBeGreaterThan(0);
    for (const e of all) {
      if (e.year === undefined) expect(e.ticker).toBeUndefined();
      else expect(e.ticker!.length).toBeLessThanOrEqual(3);
    }
    const words = new Set(
      watched.society.history.events
        .filter((ev) => ev.notable)
        .map((ev) => describePlain(watched, ev)),
    );
    for (const line of lines) expect(words.has(line)).toBe(true);
    // A decade without a notable event reports an empty ticker, not a missing one.
    expect(yearly.every((e) => Array.isArray(e.ticker))).toBe(true);
  });

  it("carries the mesh on the mesh event only, the same object the world keeps", () => {
    const events: ProgressEvent[] = [];
    const world = generateWorld({ seed: "progress", size: "tiny" }, (e) => events.push(e));
    const withMesh = events.filter((e) => e.mesh !== undefined).map((e) => e.stage);
    expect(withMesh).toEqual(["mesh"]);
    expect(events[0]!.mesh).toBe(world.geography.mesh);
  });
});
