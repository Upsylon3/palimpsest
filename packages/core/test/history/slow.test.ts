import { beforeAll, describe, expect, it } from "vitest";
import { checkHistoryInvariants } from "../../src/history/invariants";
import { historyStats, type HistoryStats } from "../../src/history/stats";
import { landmassQualifies, namedLakeIds, namedRiverIds } from "../../src/history/features";
import { describeEvent, describePlain } from "../../src/text/describe";
import { glossLine } from "../../src/text/entity";
import { lexiconDistance } from "../../src/language/sound-change";
import { NAME_UNIQUENESS, foldName, maxSyllablesOf } from "../../src/language/names";
import type { NameKind } from "../../src/language/names";
import { INNOVATION, eraYear } from "../../src/history/innovations";
import { LANDMARK_KINDS } from "../../src/history/landmarks";
import { SUCCESSION_LAWS } from "../../src/history/types";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { nameStats } from "./name-stats";
import { TONE } from "../text/tone";

// The targets of docs/CALIBRATION.md, on standard worlds with their default 1 500 years of
// history. Opt in with HISTORY_SLOW=1.
const slow = process.env.HISTORY_SLOW === "1";

/** The eight standard seeds of CALIBRATION.md. */
const SEEDS = ["palimpsest", "a", "b", "x1", "perf-1", "seed-1", "det-0", "hello"];

const worlds = new Map<string, World>();
/** The standard world of a seed, built once for every check below. */
function worldOf(seed: string): World {
  let world = worlds.get(seed);
  if (world === undefined) worlds.set(seed, (world = generateWorld({ seed, size: "standard" })));
  return world;
}

describe.skipIf(!slow).each(["palimpsest", "a"])("history targets on standard %s", (seed) => {
  let world: World;
  let stats: HistoryStats;
  beforeAll(() => {
    world = worldOf(seed);
    stats = historyStats(world);
    console.log(
      `${seed}: ${stats.settlements} settlements, largest ${Math.round(stats.largestSettlement)}, settled ${stats.settledProvinces}/${stats.cradleProvinces}; ` +
        `${stats.realmsEver} realms ever, ${stats.realmsAlive} alive, median lifespan ${stats.medianRealmLifespan}; ` +
        `${stats.peoplesAlive} peoples alive, ${stats.peoplesTotal} in all; ` +
        `${stats.wars} wars (${stats.warsPerRealmCentury.toFixed(2)} per realm per century), ${stats.battles} battles, median length ${stats.medianWarLength}, ${Math.round(100 * stats.warsWithBattle)} % fought`,
    );
  }, 300_000);

  it("has 500 to 2,500 settlements at the present, the largest of 30,000 to 400,000 people", () => {
    expect(stats.settlements).toBeGreaterThanOrEqual(500);
    expect(stats.settlements).toBeLessThanOrEqual(2500);
    expect(stats.largestSettlement).toBeGreaterThanOrEqual(30_000);
    expect(stats.largestSettlement).toBeLessThanOrEqual(400_000);
  });
  // Epidemics set the frontier back, and on palimpsest's large continents colonists still go out
  // in the last years. Dry land fills up last.
  it("has at least 55 % of the continents' provinces settled", () => {
    expect(stats.settledProvinces / stats.cradleProvinces).toBeGreaterThanOrEqual(0.55);
  });

  // 250, not 150, since unions of crowns: see CALIBRATION.md.
  it("has realms by year 300, 10 to 500 ever and at least 3 alive at the present", () => {
    const first = world.society.history.realms.reduce((m, r) => Math.min(m, r.founded), Infinity);
    expect(first).toBeLessThanOrEqual(300);
    expect(stats.realmsEver).toBeGreaterThanOrEqual(10);
    expect(stats.realmsEver).toBeLessThanOrEqual(500);
    expect(stats.realmsAlive).toBeGreaterThanOrEqual(3);
  });
  it("has a median realm lifespan of 80 to 500 years", () => {
    expect(stats.medianRealmLifespan).toBeGreaterThanOrEqual(80);
    expect(stats.medianRealmLifespan).toBeLessThanOrEqual(500);
  });

  // SPLIT_KM is calibrated in CALIBRATION.md.
  it("splits peoples, each daughter language 0.1 to 0.5 from its parent's", () => {
    const { peoples, languages, history } = world.society;
    const founded = history.events.filter((e) => e.type === "people-founded");
    expect(peoples.length).toBeGreaterThan(founded.length);
    for (const p of peoples.filter((q) => q.parent >= 0)) {
      const d = lexiconDistance(
        languages[peoples[p.parent]!.languageId]!,
        languages[p.languageId]!,
      );
      expect(d).toBeGreaterThanOrEqual(0.1);
      expect(d).toBeLessThanOrEqual(0.5);
    }
  });

  // One calm world in 60 has fewer than 0.3 (docs/CALIBRATION.md, "The slow suite's limits").
  it("has 0.25 to 4 wars per realm per century, of a median 1 to 8 years, at least 90 % with a battle", () => {
    expect(stats.warsPerRealmCentury).toBeGreaterThanOrEqual(0.25);
    expect(stats.warsPerRealmCentury).toBeLessThanOrEqual(4);
    expect(stats.medianWarLength).toBeGreaterThanOrEqual(1);
    expect(stats.medianWarLength).toBeLessThanOrEqual(8);
    expect(stats.warsWithBattle).toBeGreaterThanOrEqual(0.9);
  });

  it("has 3 to 120 open trade routes at the present", () => {
    const open = world.society.history.routes.filter((r) => r.closed < 0).length;
    expect(open).toBeGreaterThanOrEqual(3);
    expect(open).toBeLessThanOrEqual(120);
  });

  // Measured on each people's own names.
  it('spreads settlement names: a head concept in 30 % or less of a people\'s, "new" in 8 % or less', () => {
    const names = nameStats(world);
    const big = names.peoples.filter((p) => p.settlements >= 20);
    expect(big.length).toBeGreaterThan(0);
    for (const p of big) {
      expect(p.topHeadShare, `people ${p.people}: ${p.topHead}`).toBeLessThanOrEqual(0.3);
    }
    expect(names.newCount / names.names).toBeLessThanOrEqual(0.08);
  });
});

// Names for the land, on the standard seed the docs quote.
describe.skipIf(!slow)("names of the land on standard palimpsest", () => {
  let world: World;
  beforeAll(() => {
    world = worldOf("palimpsest");
    const f = world.society.features;
    const lines: string[] = [];
    for (const [kind, ids] of [
      ["landmass", f.landmass],
      ["sea", f.waterBody],
      ["lake", f.lake],
      ["river", f.river],
    ] as const) {
      for (const id of [...ids].filter((n) => n >= 0).slice(0, 3)) {
        lines.push(`${kind}: ${world.society.names[id]!.text}, ${glossLine(world, id, 1500)}`);
      }
    }
    console.log(lines.join(", "));
  }, 300_000);

  /** The provinces a people ever settled, by the log. */
  const settled = (): Set<number> => {
    const out = new Set<number>();
    for (const e of world.society.history.events) {
      if (e.type === "people-founded" || e.type === "province-settled") out.add(e.province);
    }
    return out;
  };

  it("names every continent and island of 1 000 km² or more that was settled", () => {
    const reached = new Set([...settled()].map((p) => world.provinces.provinces[p]!.landmass));
    for (const id of reached) {
      if (landmassQualifies(world.geography.landmasses[id]!)) {
        expect(world.society.features.landmass[id]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("names every qualifying river and lake beside a settled province", () => {
    const g = world.geography;
    const provinces = settled();
    const f = world.society.features;
    for (const id of namedRiverIds(world)) {
      if (
        [...g.hydrology.rivers[id]!.cells].some((c) =>
          provinces.has(world.provinces.provinceOf[c]!),
        )
      ) {
        expect(f.river[id], `river ${id}`).toBeGreaterThanOrEqual(0);
      }
    }
    const mesh = g.mesh;
    for (const id of namedLakeIds(world)) {
      let beside = false;
      for (const c of g.hydrology.lakes[id]!.cells) {
        for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
          if (provinces.has(world.provinces.provinceOf[mesh.neighborList[k]!]!)) beside = true;
        }
      }
      if (beside) expect(f.lake[id], `lake ${id}`).toBeGreaterThanOrEqual(0);
    }
  });
});

// The chronicles read plainly: no realm named twice, no long war sentence, few city lines.
describe.skipIf(!slow).each(SEEDS)("standard %s", (seed) => {
  let world: World;
  beforeAll(() => {
    world = worldOf(seed);
  }, 300_000);

  it("keeps every rule of its history", () => {
    expect(checkHistoryInvariants(world).map((v) => `${v.code}: ${v.message}`)).toEqual([]);
  });

  it("tells every event in a plain sentence that names no realm twice, and wars in at most 220 characters", () => {
    const wars = ["war-declared", "peace", "battle", "province-conquered"];
    for (const e of world.society.history.events) {
      const text = describePlain(world, e);
      expect(text).toMatch(/^\p{Lu}.*\.$/u);
      expect(text).not.toContain("(also named");
      expect(text).not.toMatch(TONE);
      if (wars.includes(e.type)) expect(text.length, text).toBeLessThanOrEqual(220);
      const seen = new Set<number>();
      for (const part of describeEvent(world, e)) {
        if (typeof part === "string" || !("ref" in part) || part.ref.kind !== "realm") continue;
        expect(seen.has(part.ref.id), text).toBe(false);
        seen.add(part.ref.id);
      }
    }
  });

  it("marks few cities and few conquests as notable", () => {
    const notable = world.society.history.events.filter((e) => e.notable);
    const cities = notable.filter((e) => e.type === "settlement-grew");
    expect(cities.length).toBeLessThanOrEqual(notable.length * 0.25);
    // One peace passes on its provinces in one year: at most two of them are notable.
    const byPeace = new Map<string, number>();
    for (const e of notable) {
      if (e.type !== "province-conquered") continue;
      const key = `${e.year}:${e.wars[0]}`;
      byPeace.set(key, (byPeace.get(key) ?? 0) + 1);
    }
    for (const n of byPeace.values()) expect(n).toBeLessThanOrEqual(2);
  });
});

// Name lengths, religions and the rest of the deeper history.
describe.skipIf(!slow)(
  "names, religions, epidemics, innovations, landmarks, reigns, laws and arms on eight standard seeds",
  () => {
    const byKind = new Map<NameKind, number[]>();
    let places = 0;
    let shared = 0;
    const living: number[] = [];
    const prophetic: number[] = [];
    // Per seed: its wars, and those of them fought to spread a faith.
    const wars: { all: number; holy: number }[] = [];
    // Great epidemics: the years between outbreaks, the share of the world each killed, and
    // whether the world was back to its people at the outbreak within 200 years (by snapshot).
    const intervals: number[] = [];
    const mortality: number[] = [];
    const recovered: boolean[] = [];
    // Innovations: whether a living realm knows the carrack at the present, and its first year;
    // the year the heavy plough first appeared.
    const carracks: { known: boolean; year: number }[] = [];
    const ploughs: number[] = [];
    // Landmarks at the present: how many per seed, how many in ruins, and the seeds with each kind.
    const landmarks: number[] = [];
    let ruins = 0;
    const kindSeeds = new Map<string, number>();
    // Reigns and realms of all eight seeds (a reign or realm still going counts to the present).
    const reigns: { length: number; minor: boolean; usurped: boolean }[] = [];
    const realmLives: number[] = [];
    // Per seed: the largest share of realms under one law, the laws seen, the largest share of
    // dynasties with one field tincture, and arms that two dynasties share.
    const topLaw: number[] = [];
    const lawSeeds = new Map<string, number>();
    const topField: number[] = [];
    const sharedArms: number[] = [];
    // The two leading aspects of every folk faith.
    const folkPairs = new Map<string, number>();
    let folk = 0;
    beforeAll(() => {
      for (const seed of SEEDS) {
        const world = worldOf(seed);
        const stats = historyStats(world);
        living.push(stats.religionsNow);
        prophetic.push(stats.prophetic);
        const h = world.society.history;
        const holy = h.wars.filter((w) => w.goalKind === "holy-war").length;
        wars.push({ all: h.wars.length, holy });
        const great = h.epidemics.filter((e) => e.kind === "great");
        great.forEach((e, i) => {
          if (i > 0) intervals.push(e.began - great[i - 1]!.began);
          mortality.push(e.deaths / e.population);
          if (e.ended < 0 || e.began + 200 > h.years) return;
          recovered.push(
            h.snapshots.some(
              (s) =>
                s.year >= e.ended &&
                s.year <= e.began + 200 &&
                s.provincePopulation.reduce((n, v) => n + v, 0) >= e.population,
            ),
          );
        });
        const last = h.snapshots.at(-1)!;
        const bit = 1 << INNOVATION.carrack;
        carracks.push({
          known: Array.from(last.realmInnovations).some(
            (b, r) => last.realmAlive[r] === 1 && (b & bit) !== 0,
          ),
          year: h.innovations[INNOVATION.carrack]!.year,
        });
        landmarks.push(h.landmarks.length);
        ruins += h.landmarks.filter((l) => last.landmarkState[l.id] === 4).length;
        for (const k of new Set(h.landmarks.map((l) => l.kind))) {
          kindSeeds.set(k, (kindSeeds.get(k) ?? 0) + 1);
        }
        for (const r of h.reigns) {
          reigns.push({
            length: (r.end < 0 ? h.years : r.end) - r.start,
            minor: r.regent >= 0,
            usurped: r.how === "usurpation",
          });
        }
        for (const r of h.realms) realmLives.push((r.ended < 0 ? h.years : r.ended) - r.founded);
        const laws = Object.entries(stats.laws);
        topLaw.push(Math.max(...laws.map(([, n]) => n)) / laws.reduce((a, [, n]) => a + n, 0));
        for (const [law, n] of laws) if (n > 0) lawSeeds.set(law, (lawSeeds.get(law) ?? 0) + 1);
        const fields = new Map<string, number>();
        const arms = new Set<string>();
        let alike = 0;
        for (const d of h.dynasties) {
          fields.set(d.arms.field[0], (fields.get(d.arms.field[0]) ?? 0) + 1);
          const key = JSON.stringify(d.arms);
          if (arms.has(key)) alike++;
          arms.add(key);
        }
        topField.push(Math.max(...fields.values()) / h.dynasties.length);
        sharedArms.push(alike);
        for (const r of h.religions) {
          if (r.origin !== "folk") continue;
          folk++;
          const pair = r.aspects.slice(0, 2).sort().join("+");
          folkPairs.set(pair, (folkPairs.get(pair) ?? 0) + 1);
        }
        const plough = h.innovations[INNOVATION["heavy-plough"]]!.year;
        if (plough >= 0) ploughs.push(eraYear(plough, h.years));
        const names = world.society.names;
        const texts = new Map<string, number>();
        for (const r of names) {
          byKind.set(r.kind, [...(byKind.get(r.kind) ?? []), r.syllables]);
          if (NAME_UNIQUENESS[r.kind] !== "local") continue;
          texts.set(foldName(r.text), (texts.get(foldName(r.text)) ?? 0) + 1);
        }
        for (const count of texts.values()) {
          places += count;
          if (count > 1) shared += count;
        }
      }
    }, 600_000);

    it("keeps 90 % of each kind's names at 3 syllables or fewer, and 2 to 10 % at 4", () => {
      for (const [kind, syllables] of byKind) {
        const share = (test: (n: number) => boolean) =>
          syllables.filter(test).length / syllables.length;
        // At most a tenth are longer, rounded up: the eight worlds have only a dozen or two of seas.
        const longer = syllables.filter((n) => n > 3).length;
        expect(longer, kind).toBeLessThanOrEqual(Math.ceil(0.1 * syllables.length));
        // The floor needs many names: settlements, provinces, rivers and landmarks. Dynasties
        // have about 1,000, of which 2.0 % reach 4 (of 5,500 on 40 worlds), so a floor of 2 % would
        // hold or fail by luck. Landmasses, lakes and seas have a few dozen to a hundred.
        if (maxSyllablesOf(kind) === 4 && syllables.length >= 1500) {
          expect(
            share((n) => n === 4),
            kind,
          ).toBeGreaterThanOrEqual(0.02);
        }
      }
    });
    it("has a mean of 1.8 to 2.8 syllables for each kind of 500 names or more", () => {
      for (const [kind, syllables] of byKind) {
        // As for the floor above: a kind of a hundred names, such as lakes, takes its
        // head word from the few languages that named one, so its mean rests on a few dozen roots.
        if (syllables.length < 500) continue;
        const mean = syllables.reduce((a, b) => a + b, 0) / syllables.length;
        expect(mean, kind).toBeGreaterThanOrEqual(1.8);
        expect(mean, kind).toBeLessThanOrEqual(2.8);
      }
    });
    it("shares a text between places for at most 8 % of the place names", () => {
      expect(shared / places).toBeLessThanOrEqual(0.08);
    });

    it("has 3 to 15 living religions at the present", () => {
      console.log(`religions living: ${living.join(" ")}; by prophets: ${prophetic.join(" ")}`);
      for (const n of living) {
        expect(n).toBeGreaterThanOrEqual(3);
        expect(n).toBeLessThanOrEqual(15);
      }
    });

    it("has a prophetic religion on at least 6 of the 8 seeds", () => {
      expect(prophetic.filter((n) => n >= 1).length).toBeGreaterThanOrEqual(6);
    });

    // The targets are 5 seeds of 8 and 1 to 10 %, but eight worlds are too few to hold them to it:
    // of 140, 65 % have a holy war (docs/CALIBRATION.md).
    it("fights holy wars on at least 2 of the 8 seeds, 0.1 to 10 % of all wars", () => {
      console.log(`holy wars: ${wars.map((w) => `${w.holy} of ${w.all}`).join(", ")}`);
      expect(wars.filter((w) => w.holy > 0).length).toBeGreaterThanOrEqual(2);
      const total = (f: (w: (typeof wars)[number]) => number) => wars.reduce((n, w) => n + f(w), 0);
      const share = total((w) => w.holy) / total((w) => w.all);
      expect(share).toBeGreaterThanOrEqual(0.001);
      expect(share).toBeLessThanOrEqual(0.1);
    });

    const median = (a: readonly number[]): number =>
      [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
    // The target is 150 to 400, and 139 worlds reach it with 279; the median of eight worlds, which
    // have some ten such intervals, strays further (docs/CALIBRATION.md, "What befalls places").
    it("has great epidemics a median of 140 to 600 years apart", () => {
      console.log(`great epidemic intervals: ${[...intervals].sort((a, b) => a - b).join(" ")}`);
      expect(intervals.length).toBeGreaterThanOrEqual(3);
      expect(median(intervals)).toBeGreaterThanOrEqual(140);
      expect(median(intervals)).toBeLessThanOrEqual(600);
    });

    it("kills a median 15 to 40 % of the world in a great epidemic", () => {
      console.log(`great epidemic mortality: ${mortality.map((m) => m.toFixed(2)).join(" ")}`);
      expect(median(mortality)).toBeGreaterThanOrEqual(0.15);
      expect(median(mortality)).toBeLessThanOrEqual(0.4);
    });

    it("recovers its people within 200 years after at least 60 % of great epidemics", () => {
      expect(recovered.length).toBeGreaterThanOrEqual(5);
      expect(recovered.filter(Boolean).length / recovered.length).toBeGreaterThanOrEqual(0.6);
    });

    // Known in 69 % of 139 worlds: eight have it on six seeds only one time in two.
    it("has the carrack known on at least 3 of the 8 seeds, never before era 1 300", () => {
      expect(carracks.filter((c) => c.known).length).toBeGreaterThanOrEqual(3);
      for (const c of carracks) if (c.year >= 0) expect(c.year).toBeGreaterThanOrEqual(1300);
    });

    it("has 30 to 900 landmarks on each seed, 10 to 40 % of them in ruins (all seeds), every kind on 4 seeds", () => {
      for (const n of landmarks) {
        expect(n).toBeGreaterThanOrEqual(30);
        expect(n).toBeLessThanOrEqual(900);
      }
      const share = ruins / landmarks.reduce((a, b) => a + b, 0);
      expect(share).toBeGreaterThanOrEqual(0.1);
      expect(share).toBeLessThanOrEqual(0.4);
      for (const k of LANDMARK_KINDS) expect(kindSeeds.get(k) ?? 0, k).toBeGreaterThanOrEqual(4);
    });

    it("has reigns of a median 12 to 25 years, 3 to 15 % of 40 or more, at most 20 % begun as a minor and 3 to 10 % usurped", () => {
      const lengths = reigns.map((r) => r.length).sort((a, b) => a - b);
      const median = lengths[lengths.length >> 1]!;
      expect(median).toBeGreaterThanOrEqual(12);
      expect(median).toBeLessThanOrEqual(25);
      const share = (f: (r: (typeof reigns)[number]) => boolean) =>
        reigns.filter(f).length / reigns.length;
      expect(share((r) => r.length >= 40)).toBeGreaterThanOrEqual(0.03);
      expect(share((r) => r.length >= 40)).toBeLessThanOrEqual(0.15);
      expect(share((r) => r.minor)).toBeLessThanOrEqual(0.2);
      expect(share((r) => r.usurped)).toBeGreaterThanOrEqual(0.03);
      expect(share((r) => r.usurped)).toBeLessThanOrEqual(0.1);
    });

    it("has a median realm lifespan of 80 years or more", () => {
      const lives = [...realmLives].sort((a, b) => a - b);
      expect(lives[lives.length >> 1]).toBeGreaterThanOrEqual(80);
    });

    // In a calm world most peoples are peaceful, and the chiefdoms of those elect.
    it("keeps every law under 75 % of a world's realms and each law on 4 seeds", () => {
      for (const share of topLaw) expect(share).toBeLessThanOrEqual(0.75);
      for (const law of SUCCESSION_LAWS)
        expect(lawSeeds.get(law) ?? 0, law).toBeGreaterThanOrEqual(4);
    });

    it("keeps every field tincture under 35 % of a world's dynasties, and no two arms alike", () => {
      for (const share of topField) expect(share).toBeLessThanOrEqual(0.35);
      for (const n of sharedArms) expect(n).toBe(0);
    });

    it("leads no more than half the folk faiths with one pair of aspects", () => {
      for (const n of folkPairs.values()) expect(n).toBeLessThanOrEqual(folk / 2);
    });

    it("has the first heavy plough at a median era of 250 to 700", () => {
      expect(ploughs.length).toBeGreaterThanOrEqual(6);
      const sorted = [...ploughs].sort((a, b) => a - b);
      const m = sorted[Math.floor(sorted.length / 2)]!;
      expect(m).toBeGreaterThanOrEqual(250);
      expect(m).toBeLessThanOrEqual(700);
    });
  },
);
