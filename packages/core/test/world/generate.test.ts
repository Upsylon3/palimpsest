import { describe, expect, it } from "vitest";
import { GENERATOR_VERSION } from "../../src/version";
import { withLists } from "../../src/save/record";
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
  "0.4.0": "1dd0d285ecec1edc8e2584df7fe0e241",
  "0.4.2": "bebf2516392b0cf31e3b7d69d731a62e",
  "0.5.0-dev": "3128b0c7a6d9fee1a9429c55183f7068",
  "0.5.0": "399c88305a9efbf4d51a8dcffaea75ab",
  "1.1.0-dev": "73516a4c649d1ab107ec13c655f0cca5",
  "1.1.0": "7ef04fc9c0aee0352543b735f0949fd7",
  "1.2.0-dev": "b270900068c267a39bab1ad904197319",
  "1.2.0": "a9cad3ad00f8654741fb36b2ce3ff907",
  "1.3.0-dev": "777cde20e67a8db61fb0c73af31541fa",
  "1.3.0": "186ab47e46ecaa4c8db58722b94fb725",
  "1.5.0": "bb1d162151460c43163c83caf1582342",
  "2.0.0-dev": "980c697018614affebf1dabd340deb79",
};

/**
 * The same for standard seed 'palimpsest-golden' with its default history, which has what a tiny
 * world lacks (wars, revolts, splits). Pinned from 0.2.0 on.
 */
const GOLDEN_STANDARD: Record<string, string> = {
  "0.2.0": "59a48f0206d7f6ece56787b5ba212dce",
  "0.3.0-dev": "d9fd9207ad5f4998ed2b0a979dabc551",
  "0.3.0": "0c036cc296831e720589e0b5037f3c83",
  "0.4.0": "c6267381759fb9af623ba5cfc3c16b75",
  "0.4.2": "cd95efcce0ec0fcc318e20b6222005fb",
  "0.5.0-dev": "cfef7ff730f149e341c7b8e50788f8fc",
  "0.5.0": "8ef37b1b6ee28c4df99f0cd7da2f5322",
  "1.1.0-dev": "2031aabd68d279d417571877e8186afe",
  "1.1.0": "2852ce9744f7c8eeb4254e9e3480a2c1",
  "1.2.0-dev": "3f37f508b612b5558d02c6f29ef37ebf",
  "1.2.0": "fa836e2c890d5b8ec69e690da28df937",
  "1.3.0-dev": "b503cd8b8efc88cc4dada7a50ffcb77c",
  "1.3.0": "650405967d8fe4ef3c12cd0c2b547a53",
  "1.5.0": "72e5bab9f203f5fd7ddb9a194f22cf53",
  "2.0.0-dev": "b9d51b9c969ccbe37522e15bdcf37c41",
};

describe("generateWorld", () => {
  it("generates the same world twice in one process, and a copy of it is the same", () => {
    const world = generateWorld({ seed: "inv-0", size: "tiny" });
    expect(world.generatorVersion).toBe(GENERATOR_VERSION);
    const digest = worldDigest(world);
    expect(worldDigest(generateWorld({ seed: "inv-0", size: "tiny" }))).toBe(digest);
    // Workers hand the world over as a structured clone.
    expect(worldDigest(withLists(structuredClone(world)))).toBe(digest);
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

  it("reports each stage once, in order, with the mesh, then the elevation before and after erosion", () => {
    const all: ProgressEvent[] = [];
    const world = generateWorld({ seed: "progress", size: "tiny" }, (e) => all.push(e));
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
    // The mesh comes once, with its own stage, and is the object the world keeps.
    expect(events.filter((e) => e.mesh !== undefined).map((e) => e.stage)).toEqual(["mesh"]);
    expect(events[0]!.mesh).toBe(world.geography.mesh);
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
    // Every ticker line words a notable event of the finished log, without what the log adds.
    const lines = yearly.flatMap((e) => e.ticker ?? []);
    expect(lines.length).toBeGreaterThan(0);
    for (const e of all) {
      if (e.year === undefined) expect(e.ticker).toBeUndefined();
      else expect(e.ticker!.length).toBeLessThanOrEqual(3);
    }
    const words = new Set(
      watched.society.history.events
        .filter((ev) => ev.notable)
        .map((ev) => describePlain(watched, ev, true)),
    );
    for (const line of lines) expect(words.has(line)).toBe(true);
    // A decade without a notable event reports an empty ticker, not a missing one.
    expect(yearly.every((e) => Array.isArray(e.ticker))).toBe(true);
  });
});
