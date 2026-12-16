import { beforeAll, describe, expect, it } from "vitest";
import { Biome } from "../../src/biomes/biomes";
import { NAME_UNIQUENESS, foldName } from "../../src/language/names";
import { effectiveCapacity } from "../../src/history/demography";
import {
  FOUNDING_POPULATION,
  chooseCradles,
  cradleCount,
  cradleSites,
} from "../../src/peoples/peoples";
import {
  cultureFor,
  homelandBiome,
  provinceDensity,
  subsistenceSuits,
} from "../../src/peoples/culture";
import { createStreams } from "../../src/rng/streams";
import { stateAt } from "../../src/history/state";
import { generateWorld } from "../../src/world/generate";
import { worldDigest } from "../../src/world/digest";
import type { World } from "../../src/world/types";
import { readContext } from "../history/helpers";

/** The peoples founded at year 0: later splits add daughters, with a parent. */
const foundersOf = (world: World) => world.society.peoples.filter((p) => p.parent < 0);

const CASES: { name: string; seed: string; size: "tiny" | "standard" }[] = [
  { name: "tiny golden", seed: "palimpsest-golden", size: "tiny" },
  { name: "tiny inv-0", seed: "inv-0", size: "tiny" },
  { name: "standard det-0", seed: "det-0", size: "standard" },
  { name: "standard palimpsest", seed: "palimpsest", size: "standard" },
];

describe.each(CASES)("founding peoples on $name", ({ seed, size }) => {
  let world: World;
  beforeAll(() => {
    world = generateWorld({ seed, size });
  }, 60_000);

  it("gives every cradle landmass a cradle (at a candidate first), all distinct", () => {
    const sites = cradleSites(world);
    const cradles = foundersOf(world).map((p) => p.originProvince);
    expect(new Set(cradles).size).toBe(cradles.length);
    const provinces = world.provinces.provinces;
    const densities = provinces.map((p) => provinceDensity(p.id, world)).sort((a, b) => a - b);
    const rank = densities.filter((d) => d < sites.threshold).length / densities.length;
    expect(rank).toBeLessThan(0.6);
    for (const c of cradles) {
      expect([...sites.candidates, ...sites.reserve]).toContain(c);
    }
    for (const c of cradles.slice(0, sites.landmasses.length))
      expect(sites.candidates).toContain(c);
    for (const lm of sites.landmasses) {
      expect(cradles.some((c) => provinces[c]!.landmass === lm)).toBe(true);
    }
    // Continents and large landmasses are covered; islands (below the cutoff) never get one.
    for (const m of world.geography.landmasses) {
      if (m.kind === "continent" && sites.landmasses.length > 0 && !sites.landmasses.includes(m.id))
        continue;
      if (m.kind !== "continent" && !sites.landmasses.includes(m.id)) {
        expect(cradles.some((c) => provinces[c]!.landmass === m.id)).toBe(false);
      }
    }
  });

  it("has max(foundingPeoples, cradle landmasses) peoples while qualifying provinces last", () => {
    const sites = cradleSites(world);
    const wanted = cradleCount(world, world.settings.foundingPeoples);
    expect(wanted).toBe(Math.max(world.settings.foundingPeoples, sites.landmasses.length));
    const available = sites.candidates.length + sites.reserve.length;
    expect(foundersOf(world)).toHaveLength(Math.min(wanted, available));
    if (available >= wanted) expect(foundersOf(world)).toHaveLength(wanted);
    expect(foundersOf(world).length).toBeGreaterThanOrEqual(1);
  });

  it("takes a cradle below the 60th percentile only when the pool ran short", () => {
    const sites = cradleSites(world);
    const cradles = foundersOf(world).map((p) => p.originProvince);
    const low = cradles.filter((c) => !sites.candidates.includes(c));
    if (low.length === 0) return;
    // Every candidate is a cradle already, and the widened ones are the densest of the reserve.
    for (const c of sites.candidates) expect(cradles).toContain(c);
    expect(foundersOf(world)).toHaveLength(
      Math.min(
        cradleCount(world, world.settings.foundingPeoples),
        sites.candidates.length + sites.reserve.length,
      ),
    );
    for (const c of low) {
      expect(world.provinces.provinces[c]!.capacity).toBeGreaterThanOrEqual(1_000);
      for (const r of sites.reserve) {
        if (provinceDensity(r, world) > provinceDensity(c, world)) expect(cradles).toContain(r);
      }
    }
  });

  it("gives each people its own language and unique names", () => {
    const { peoples, languages, names } = world.society;
    expect(languages).toHaveLength(peoples.length);
    expect(new Set(peoples.map((p) => p.languageId)).size).toBe(peoples.length);
    for (const p of peoples) {
      const language = languages[p.languageId]!;
      expect(language.nameId).toBeGreaterThanOrEqual(0);
      const people = names[p.nameId]!;
      expect(people.kind).toBe("people");
      expect(people.gloss).toMatch(/^(the|people of the) /);
      expect(people.languageId).toBe(p.languageId);
      expect(names[language.nameId]!.kind).toBe("language");
    }
    // Names a reader must tell apart are unique (place names may repeat far apart).
    const folded = names
      .filter((n) => NAME_UNIQUENESS[n.kind] === "world")
      .map((n) => foldName(n.text));
    expect(new Set(folded).size).toBe(folded.length);
    // The cradle provinces are named in the founding language.
    for (const p of foundersOf(world)) {
      const id = world.society.features.province[p.originProvince]!;
      expect(id).toBeGreaterThanOrEqual(0);
      expect(names[id]!.kind).toBe("province");
      expect(names[id]!.languageId).toBe(p.languageId);
    }
  });

  it("keeps culture in [0, 1] and seafaring above 0.5 only on a coast", () => {
    for (const p of foundersOf(world)) {
      const c = p.culture;
      for (const v of [c.seafaring, c.martial, c.mercantile]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      if (c.seafaring > 0.5)
        expect(world.provinces.provinces[p.originProvince]!.coastal).toBe(true);
      expect(
        subsistenceSuits(c.subsistence, p.originProvince, world) || c.subsistence === "farming",
      ).toBe(true);
    }
  });

  it("records a notable people-founded event at year 0 per people", () => {
    const events = world.society.history.events.filter((e) => e.type === "people-founded");
    expect(events.length).toBeGreaterThan(0);
    expect(events).toHaveLength(foundersOf(world).length);
    for (const [i, e] of events.entries()) {
      const p = foundersOf(world)[i]!;
      expect(e.year).toBe(0);
      expect(e.notable).toBe(true);
      expect(e.province).toBe(p.originProvince);
      expect(e.cell).toBe(world.provinces.provinces[p.originProvince]!.seat);
      expect(e.peoples).toEqual([p.id]);
      expect(e.causes).toEqual([
        {
          kind: "condition",
          code: "fertile-land",
          province: p.originProvince,
          realm: -1,
          people: p.id,
          value: provinceDensity(p.originProvince, world),
        },
      ]);
      const faith = world.society.history.religions.find((r) => r.people === p.id)!;
      expect(faith.origin).toBe("folk");
      expect(e.effects).toEqual([
        { kind: "people", province: p.originProvince, people: p.id },
        { kind: "people-alive", people: p.id, alive: true },
        { kind: "province-religion", province: p.originProvince, religion: faith.id },
      ]);
    }
  });

  it("shows min(20 000, effective capacity) people in each cradle in the year-0 state", () => {
    const s = stateAt(world.society.history, 0);
    expect(foundersOf(world).length).toBeGreaterThan(0);
    const cradles = new Map(foundersOf(world).map((p) => [p.originProvince, p.id]));
    const ctx = readContext(world);
    for (let p = 0; p < world.provinces.provinces.length; p++) {
      const people = cradles.get(p);
      const expected =
        people === undefined ? 0 : Math.min(FOUNDING_POPULATION, effectiveCapacity(p, people, ctx));
      expect(s.provincePopulation[p]).toBe(Math.fround(expected));
    }
    for (const p of foundersOf(world)) {
      expect(s.provincePeople[p.originProvince]).toBe(p.id);
      expect(s.peopleAlive[p.id]).toBe(1);
    }
  });

  it("is deterministic", () => {
    expect(worldDigest(generateWorld({ seed, size }))).toBe(worldDigest(world));
  }, 60_000);
});

describe("the cradle count on tiny inv-0", () => {
  it("holds foundingPeoples by widening the pool past the 60th percentile", () => {
    const world = generateWorld({ seed: "inv-0", size: "tiny" });
    const sites = cradleSites(world);
    expect(sites.candidates.length).toBeLessThan(world.settings.foundingPeoples);
    expect(foundersOf(world)).toHaveLength(world.settings.foundingPeoples);
  });
});

describe("chooseCradles", () => {
  let world: World;
  beforeAll(() => {
    world = generateWorld({ seed: "palimpsest", size: "standard" });
  }, 60_000);

  it("is a prefix-stable, distinct selection that grows with the count", () => {
    const rng = () => createStreams("cc")("peoples");
    const few = chooseCradles(world, 4, rng());
    const more = chooseCradles(world, 8, rng());
    expect(new Set(more).size).toBe(more.length);
    expect(more.slice(0, few.length)).toEqual(few);
  });

  it("spreads cradles apart: no two are neighbours when candidates are plentiful", () => {
    const cradles = chooseCradles(world, 6, createStreams("cc")("peoples"));
    const pm = world.provinces;
    for (const a of cradles) {
      for (let i = pm.adjacencyStart[a]!; i < pm.adjacencyStart[a + 1]!; i++) {
        expect(cradles).not.toContain(pm.adjacency[i]!);
      }
    }
  });
});

describe("cultureFor", () => {
  let world: World;
  beforeAll(() => {
    world = generateWorld({ seed: "palimpsest", size: "standard" });
  }, 60_000);

  it("follows the subsistence rules in order, and the homeland biome rule", () => {
    const rng = createStreams("cu")("peoples");
    for (const p of world.provinces.provinces) {
      const c = cultureFor(p.id, world, rng);
      const density = provinceDensity(p.id, world);
      const biome = homelandBiome(p.id, world);
      const steppe = [Biome.TemperateGrassland, Biome.Shrubland, Biome.Savanna].includes(
        biome as 6 | 7 | 9,
      );
      if (density >= 15) expect(c.subsistence).toBe("farming");
      else if (steppe) expect(c.subsistence).toBe("herding");
      else if (p.coastal) expect(c.subsistence).toBe("fishing");
      else expect(c.subsistence).toBe("farming");
      if (!p.coastal) expect(c.seafaring).toBeLessThanOrEqual(0.5);
      for (const v of [c.seafaring, c.martial, c.mercantile]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it("names the most common biome by area, ties to the lower value", () => {
    for (const p of world.provinces.provinces.slice(0, 40)) {
      const area = new Map<number, number>();
      for (const c of p.cells) {
        const b = world.geography.biome[c]!;
        area.set(b, (area.get(b) ?? 0) + world.geography.mesh.area[c]!);
      }
      const top = Math.max(...area.values());
      const lowest = Math.min(...[...area].filter(([, a]) => a === top).map(([b]) => b));
      expect(homelandBiome(p.id, world)).toBe(lowest);
    }
  });
});
