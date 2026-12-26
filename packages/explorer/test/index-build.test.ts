import { PLACE_EVENTS, foldName, generateWorld, placesStruck, type World } from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import {
  INDEX_KINDS,
  buildWorldIndex,
  type Csr,
  type WorldIndex,
} from "../src/worker/index-build.js";
import { search } from "../src/ui/search-index.js";
import { worldWith } from "./world-with.js";

let world: World;
let index: WorldIndex;

beforeAll(() => {
  world = generateWorld({ seed: "index", size: "tiny" });
  index = buildWorldIndex(world);
});

const row = (csr: Csr, id: number): number[] =>
  Array.from(csr.items.subarray(csr.start[id]!, csr.start[id + 1]!));

/** Event ids that involve entity `id`, by brute force over the log. */
const expected = (
  pick: (e: World["society"]["history"]["events"][number]) => number[],
  id: number,
) => world.society.history.events.filter((e) => pick(e).includes(id)).map((e) => e.id);

describe("buildWorldIndex events", () => {
  it("has one row per entity and lists each event under every subject it involves", () => {
    const h = world.society.history;
    expect(h.events.length).toBeGreaterThan(0);
    const cases: [string, Csr, number, (e: (typeof h.events)[number]) => number[]][] = [
      ["realm", index.byRealm, h.realms.length, (e) => e.realms],
      [
        "settlement",
        index.bySettlement,
        h.settlements.length,
        // A disaster names the three places it struck worst, and stands on the page of each.
        (e) => (PLACE_EVENTS.has(e.type) ? placesStruck(e) : e.settlements),
      ],
      [
        "province",
        index.byProvince,
        world.provinces.provinces.length,
        (e) => [e.province, ...e.provinces],
      ],
      ["people", index.byPeople, world.society.peoples.length, (e) => e.peoples],
      ["war", index.byWar, h.wars.length, (e) => e.wars],
    ];
    for (const [what, csr, count, pick] of cases) {
      expect(count, what).toBeGreaterThan(0);
      expect(csr.start.length, what).toBe(count + 1);
      expect(csr.start[0], what).toBe(0);
      expect(csr.start[count], what).toBe(csr.items.length);
      for (let id = 0; id < count; id++) {
        const found = row(csr, id);
        expect(found, `${what} ${id}`).toEqual(expected(pick, id));
      }
    }
  });

  it("lists an event once per subject however often the record repeats it", () => {
    const events = world.society.history.events;
    const repeats = events.filter(
      (e) => new Set(e.provinces).size !== e.provinces.length || e.provinces.includes(e.province),
    );
    expect(repeats.length).toBeGreaterThan(0);
    for (let p = 0; p < world.provinces.provinces.length; p++) {
      const found = row(index.byProvince, p);
      expect(new Set(found).size).toBe(found.length);
    }
  });
});

describe("buildWorldIndex names", () => {
  it("has an entry for every name record, in record order", () => {
    const records = world.society.names;
    const names = index.names;
    expect(records.length).toBeGreaterThan(0);
    expect(names.text).toHaveLength(records.length);
    expect(names.folded).toHaveLength(records.length);
    expect(names.kind).toHaveLength(records.length);
    expect(names.id).toHaveLength(records.length);
    expect(names.coined).toHaveLength(records.length);
    records.forEach((r, i) => {
      expect(names.text[i]).toBe(r.text);
      expect(names.folded[i]).toBe(foldName(r.text));
      expect(names.coined[i]).toBe(r.coinedYear);
      expect(names.folded[i]).toBe(names.folded[i]!.toLowerCase());
    });
  });

  it("says which entity each name belongs to", () => {
    const s = world.society;
    const h = s.history;
    const holder = (nameId: number): { kind: string; id: number; nameId: number } => {
      const k = INDEX_KINDS[index.names.kind[nameId]!]!;
      return { kind: k, id: index.names.id[nameId]!, nameId };
    };
    const nameOf = (kind: string, id: number, nameId: number): number | undefined => {
      switch (kind) {
        case "realm":
          return h.realms[id]?.nameId;
        case "settlement":
          // Any name it went by: a former name finds it too.
          return h.settlements[id]?.names.some((n) => n.nameId === nameId) === true
            ? nameId
            : h.settlements[id]?.nameId;
        case "people":
          return s.peoples[id]?.nameId;
        case "language":
          return s.languages[id]?.nameId;
        case "province":
          return s.features.province[id];
        case "landmass":
          return s.features.landmass[id];
        case "water":
          return s.features.waterBody[id];
        case "lake":
          return s.features.lake[id];
        case "river":
          return s.features.river[id];
        case "range":
          return s.features.range[id];
        case "volcano":
          return s.features.volcano[id];
        case "dynasty":
          return h.dynasties[id]?.nameId;
        case "religion":
          return h.religions[id]?.nameId;
        case "landmark":
          return h.landmarks[id]?.nameId;
        case "treasure":
          return h.treasures[id]?.nameId;
        default:
          return undefined;
      }
    };
    const kinds = new Set<string>();
    s.names.forEach((_, nameId) => {
      const { kind, id } = holder(nameId);
      if (id < 0) return;
      kinds.add(kind);
      expect(nameOf(kind, id, nameId), `name ${nameId}`).toBe(nameId);
    });
    // Every entity that has a name is reachable from it.
    const named = (ids: ArrayLike<number>): number => Array.from(ids).filter((n) => n >= 0).length;
    const entries = (kind: string): number =>
      Array.from(index.names.kind).filter(
        (k, i) => INDEX_KINDS[k] === kind && index.names.id[i]! >= 0,
      ).length;
    expect(entries("realm")).toBe(named(h.realms.map((r) => r.nameId)));
    expect(entries("settlement")).toBe(
      named(h.settlements.flatMap((x) => x.names.map((n) => n.nameId))),
    );
    expect(entries("people")).toBe(named(s.peoples.map((p) => p.nameId)));
    expect(entries("language")).toBe(named(s.languages.map((l) => l.nameId)));
    expect(entries("province")).toBe(named(s.features.province));
    for (const kind of ["realm", "settlement", "people", "province"]) {
      expect(kinds.has(kind), kind).toBe(true);
    }
  });

  it("gives every name a kind that is in the table, but a given name, which many characters share", () => {
    index.names.kind.forEach((k, i) => {
      const kind = world.society.names[i]!.kind;
      expect(INDEX_KINDS[k] === undefined, world.society.names[i]!.text).toBe(kind === "given");
    });
  });

  it("finds every tomb and statue by the name of its ruler, though several bear it", () => {
    const honours = (w: World) =>
      w.society.history.landmarks.filter((l) => w.society.names[l.nameId]?.kind === "given");
    const twice = (x: World) => {
      const all = honours(x).map((l) => l.nameId);
      return new Set(all).size < all.length;
    };
    const w = worldWith("standard", (_, x) => twice(x), 9);
    const found = buildWorldIndex(w);
    for (const { id, nameId } of honours(w)) {
      const hits = search(found, w, w.society.names[nameId]!.text, 1500, 999);
      expect(hits.some(({ ref }) => ref.kind === "landmark" && ref.id === id)).toBe(true);
    }
  }, 60_000);

  it("index has events by character", () => {
    const h = world.society.history;
    expect(index.byCharacter.start.length).toBe(h.characters.length + 1);
    const ruler = h.reigns[0]!.ruler;
    const byBrute = h.events
      .filter(
        (e) =>
          e.actor === ruler || e.subjects.some((x) => x.kind === "character" && x.id === ruler),
      )
      .map((e) => e.id);
    expect(byBrute.length).toBeGreaterThan(0);
    expect(row(index.byCharacter, ruler)).toEqual(byBrute);
    // Every character is found by its given name.
    const at = index.others.id.findIndex(
      (id, i) => id === ruler && INDEX_KINDS[index.others.kind[i]!] === "character",
    );
    expect(index.others.folded[at]).toBe(
      foldName(world.society.names[h.characters[ruler]!.nameId]!.text),
    );
  });

  it("takes a name record's kind from the table: a sea is a water, and any other kind throws", () => {
    const sea = world.society.names.findIndex((r) => r.kind === "sea");
    expect(sea).toBeGreaterThanOrEqual(0);
    expect(INDEX_KINDS[index.names.kind[sea]!]).toBe("water");
    const names = world.society.names.map((r, i) => (i === 0 ? { ...r, kind: "bogus" } : r));
    const broken = { ...world, society: { ...world.society, names } } as unknown as World;
    expect(() => buildWorldIndex(broken)).toThrow(/bogus/);
  });
});

describe("buildWorldIndex for pages", () => {
  it("lists the notable events, ascending", () => {
    const expectedIds = world.society.history.events.filter((e) => e.notable).map((e) => e.id);
    expect(expectedIds.length).toBeGreaterThan(0);
    expect(Array.from(index.notable)).toEqual(expectedIds);
  });

  it("lists under a language the founding and splitting of the peoples that speak it", () => {
    const s = world.society;
    expect(index.byLanguage.start.length).toBe(s.languages.length + 1);
    for (const l of s.languages) {
      const speakers = new Set(s.peoples.filter((p) => p.languageId === l.id).map((p) => p.id));
      const expectedIds = s.history.events
        .filter(
          (e) =>
            (e.type === "people-founded" || e.type === "people-split") &&
            e.peoples.some((p) => speakers.has(p)),
        )
        .map((e) => e.id);
      expect(row(index.byLanguage, l.id), `language ${l.id}`).toEqual(expectedIds);
    }
  });
});
