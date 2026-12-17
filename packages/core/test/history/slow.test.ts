import { beforeAll, describe, expect, it } from "vitest";
import { historyStats, type HistoryStats } from "../../src/history/stats";
import { landmassQualifies, namedLakeIds, namedRiverIds } from "../../src/history/features";
import { describeEvent, describePlain } from "../../src/text/describe";
import { displayName, glossLine } from "../../src/text/entity";
import { lexiconDistance } from "../../src/language/sound-change";
import { NAME_UNIQUENESS, foldName, maxSyllablesOf } from "../../src/language/names";
import type { NameKind } from "../../src/language/names";
import { INNOVATION, eraYear } from "../../src/history/innovations";
import { LANDMARK_KINDS } from "../../src/history/landmarks";
import { SUCCESSION_LAWS } from "../../src/history/types";
import { generateWorld } from "../../src/world/generate";
import { nameStats } from "./name-stats";
import { TONE } from "../text/tone";

// Opt in with HISTORY_SLOW=1: each seed generates a standard world with 1500 years of history.
describe.skipIf(process.env.HISTORY_SLOW !== "1").each(["palimpsest", "a"])(
  "history targets on standard %s (1500 years)",
  (seed) => {
    let stats: HistoryStats;
    beforeAll(() => {
      stats = historyStats(generateWorld({ seed, size: "standard", historyYears: 1500 }));
      console.log(
        `${seed}: ${stats.settlements} settlements, largest ${Math.round(stats.largestSettlement)}, settled ${stats.settledProvinces}/${stats.cradleProvinces}`,
      );
    }, 300_000);

    it("has 700 to 2,500 settlements at the present", () => {
      expect(stats.settlements).toBeGreaterThanOrEqual(700);
      expect(stats.settlements).toBeLessThanOrEqual(2500);
    });
    it("has a largest city of 30,000 to 400,000 people", () => {
      expect(stats.largestSettlement).toBeGreaterThanOrEqual(30_000);
      expect(stats.largestSettlement).toBeLessThanOrEqual(400_000);
    });
    // 80 % before epidemics; they set the frontier back, and on palimpsest's large continents
    // colonists still go out in the last years (R109).
    it("has at least 75 % of the continents' provinces settled", () => {
      expect(stats.settledProvinces / stats.cradleProvinces).toBeGreaterThanOrEqual(0.75);
    });
  },
);

// Realms: formation, growth and revolt (the constants are calibrated in CALIBRATION.md).
describe.skipIf(process.env.HISTORY_SLOW !== "1").each(["palimpsest", "a"])(
  "realms on standard %s (1500 years)",
  (seed) => {
    let world: ReturnType<typeof generateWorld>;
    let stats: HistoryStats;
    beforeAll(() => {
      world = generateWorld({ seed, size: "standard", historyYears: 1500 });
      stats = historyStats(world);
      console.log(
        `${seed}: ${stats.realmsEver} realms ever, ${stats.realmsAlive} alive, median lifespan ${stats.medianRealmLifespan}`,
      );
    }, 300_000);

    it("has realms by year 300", () => {
      const first = world.society.history.realms.reduce((m, r) => Math.min(m, r.founded), Infinity);
      expect(first).toBeLessThanOrEqual(300);
    });
    // 250, not 150, since unions of crowns (R103): see CALIBRATION.md.
    it("has 10 to 250 realms ever", () => {
      expect(stats.realmsEver).toBeGreaterThanOrEqual(10);
      expect(stats.realmsEver).toBeLessThanOrEqual(250);
    });
    it("has at least 3 realms alive at the present", () => {
      expect(stats.realmsAlive).toBeGreaterThanOrEqual(3);
    });
    it("has a median realm lifespan of 80 to 500 years", () => {
      expect(stats.medianRealmLifespan).toBeGreaterThanOrEqual(80);
      expect(stats.medianRealmLifespan).toBeLessThanOrEqual(500);
    });
    it("keeps every alive realm's capital a living settlement inside a province it owns", () => {
      const { snapshots, settlements } = world.society.history;
      for (const s of snapshots) {
        for (let r = 0; r < s.realmAlive.length; r++) {
          if (s.realmAlive[r] !== 1) continue;
          const cap = s.realmCapital[r]!;
          expect(s.settlementAlive[cap]).toBe(1);
          expect(s.provinceOwner[settlements[cap]!.province]).toBe(r);
        }
        for (const owner of s.provinceOwner) if (owner >= 0) expect(s.realmAlive[owner]).toBe(1);
      }
    });
  },
);

// Splits are an ordinary part of a standard world (SPLIT_KM is calibrated in CALIBRATION.md).
describe.skipIf(process.env.HISTORY_SLOW !== "1").each(["palimpsest", "a"])(
  "people splits on standard %s (1500 years)",
  (seed) => {
    let world: ReturnType<typeof generateWorld>;
    beforeAll(() => {
      world = generateWorld({ seed, size: "standard", historyYears: 1500 });
      const stats = historyStats(world);
      console.log(`${seed}: ${stats.peoplesAlive} peoples alive, ${stats.peoplesTotal} in all`);
    }, 300_000);

    it("has more peoples than it was founded with", () => {
      const founded = world.society.history.events.filter((e) => e.type === "people-founded");
      expect(world.society.peoples.length).toBeGreaterThan(founded.length);
    });
    it("derives every daughter language 0.1 to 0.5 from its parent's", () => {
      const { peoples, languages } = world.society;
      for (const p of peoples.filter((q) => q.parent >= 0)) {
        const d = lexiconDistance(
          languages[peoples[p.parent]!.languageId]!,
          languages[p.languageId]!,
        );
        expect(d).toBeGreaterThanOrEqual(0.1);
        expect(d).toBeLessThanOrEqual(0.5);
      }
    });
  },
);

// Wars: how many, how long and whether they are fought (the constants are calibrated in CALIBRATION.md).
describe.skipIf(process.env.HISTORY_SLOW !== "1").each(["palimpsest", "a"])(
  "wars on standard %s (1500 years)",
  (seed) => {
    let world: ReturnType<typeof generateWorld>;
    let stats: HistoryStats;
    beforeAll(() => {
      world = generateWorld({ seed, size: "standard", historyYears: 1500 });
      stats = historyStats(world);
      console.log(
        `${seed}: ${stats.wars} wars (${stats.warsPerRealmCentury.toFixed(2)} per realm per century), ${stats.battles} battles, median length ${stats.medianWarLength}, ${Math.round(100 * stats.warsWithBattle)} % fought`,
      );
    }, 300_000);

    it("has 0.3 to 4 wars per realm per century", () => {
      expect(stats.warsPerRealmCentury).toBeGreaterThanOrEqual(0.3);
      expect(stats.warsPerRealmCentury).toBeLessThanOrEqual(4);
    });
    it("has a median war length of 1 to 8 years", () => {
      expect(stats.medianWarLength).toBeGreaterThanOrEqual(1);
      expect(stats.medianWarLength).toBeLessThanOrEqual(8);
    });
    it("fights at least one battle in at least 90 % of the wars", () => {
      expect(stats.warsWithBattle).toBeGreaterThanOrEqual(0.9);
    });
    it("keeps ownership and capitals consistent at every snapshot", () => {
      const { snapshots, settlements } = world.society.history;
      for (const s of snapshots) {
        for (let r = 0; r < s.realmAlive.length; r++) {
          if (s.realmAlive[r] !== 1) continue;
          const cap = s.realmCapital[r]!;
          expect(s.settlementAlive[cap]).toBe(1);
          expect(s.provinceOwner[settlements[cap]!.province]).toBe(r);
        }
        for (const owner of s.provinceOwner) if (owner >= 0) expect(s.realmAlive[owner]).toBe(1);
      }
    });
  },
);

// Names for the land and sentences for the events, on the standard seed the docs quote.
describe.skipIf(process.env.HISTORY_SLOW !== "1")(
  "names and sentences on standard palimpsest (1500 years)",
  () => {
    let world: ReturnType<typeof generateWorld>;
    beforeAll(() => {
      world = generateWorld({ seed: "palimpsest", size: "standard", historyYears: 1500 });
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

    it("describes every event of the log with links to its own entities only", () => {
      const names = new Set<string>();
      for (const e of world.society.history.events) {
        const text = describePlain(world, e);
        expect(text).toMatch(/^[A-Z].*\.$/);
        expect(text).not.toContain("(also named");
        names.add(displayName(world, { kind: "world", id: 0 }, e.year));
      }
      expect(names.size).toBe(1);
    });
  },
);

// The chronicles read plainly: no realm named twice, no long war sentence, few city lines.
describe.skipIf(process.env.HISTORY_SLOW !== "1").each(["palimpsest", "a", "det-0"])(
  "sentences on standard %s (1500 years)",
  (seed) => {
    let world: ReturnType<typeof generateWorld>;
    beforeAll(() => {
      world = generateWorld({ seed, size: "standard", historyYears: 1500 });
    }, 300_000);

    it("names no realm twice in one sentence", () => {
      for (const e of world.society.history.events) {
        const seen = new Set<number>();
        for (const part of describeEvent(world, e)) {
          if (typeof part === "string" || !("ref" in part) || part.ref.kind !== "realm") continue;
          expect(seen.has(part.ref.id), describePlain(world, e)).toBe(false);
          seen.add(part.ref.id);
        }
      }
    });

    it("uses no word of the tone blocklist", () => {
      for (const e of world.society.history.events) {
        const text = describePlain(world, e);
        expect(text, text).not.toMatch(TONE);
      }
    });

    it("tells wars in at most 220 characters", () => {
      const types = ["war-declared", "peace", "battle", "province-conquered"];
      for (const e of world.society.history.events) {
        if (!types.includes(e.type)) continue;
        expect(describePlain(world, e).length, describePlain(world, e)).toBeLessThanOrEqual(220);
      }
    });

    it("marks few cities and few conquests as notable", () => {
      const h = world.society.history;
      const notable = h.events.filter((e) => e.notable);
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
  },
);

// Settlement names (R68): the heads and the "new" modifier are spread, measured on each people's own names.
describe.skipIf(process.env.HISTORY_SLOW !== "1").each(["palimpsest", "a"])(
  "settlement names on standard %s",
  (seed) => {
    let stats: ReturnType<typeof nameStats>;
    beforeAll(() => {
      stats = nameStats(generateWorld({ seed, size: "standard" }));
    }, 300_000);

    it("keeps any head concept at 30 % or less of a people's names, for peoples with 20 settlements", () => {
      const big = stats.peoples.filter((p) => p.settlements >= 20);
      expect(big.length).toBeGreaterThan(0);
      for (const p of big) {
        expect(p.topHeadShare, `people ${p.people}: ${p.topHead}`).toBeLessThanOrEqual(0.3);
      }
    });
    it('uses "new" as the modifier of at most 8 % of the names', () => {
      expect(stats.newCount / stats.names).toBeLessThanOrEqual(0.08);
    });
  },
);

// Name lengths (B0, R98) and religions (C1): the eight standard seeds of CALIBRATION.md, default history.
describe.skipIf(process.env.HISTORY_SLOW !== "1")(
  "names, religions, epidemics, innovations, landmarks, reigns, laws and arms on eight standard seeds",
  () => {
    const seeds = ["palimpsest", "a", "b", "x1", "perf-1", "seed-1", "det-0", "hello"];
    const byKind = new Map<NameKind, number[]>();
    let places = 0;
    let shared = 0;
    const living: number[] = [];
    const prophetic: number[] = [];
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
      for (const seed of seeds) {
        const world = generateWorld({ seed, size: "standard" });
        const stats = historyStats(world);
        living.push(stats.religionsNow);
        prophetic.push(stats.prophetic);
        const h = world.society.history;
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
        expect(
          share((n) => n <= 3),
          kind,
        ).toBeGreaterThanOrEqual(0.9);
        expect(
          share((n) => n === 4),
          kind,
        ).toBeLessThanOrEqual(0.1);
        // The floor needs many names (R98): settlements, provinces and rivers. Landmasses, lakes
        // and seas have a few dozen to a hundred, and peoples at most 3 syllables.
        if (maxSyllablesOf(kind) === 4 && syllables.length >= 500) {
          expect(
            share((n) => n === 4),
            kind,
          ).toBeGreaterThanOrEqual(0.02);
        }
      }
    });
    it("has a mean of 1.8 to 2.8 syllables for each kind of 500 names or more", () => {
      for (const [kind, syllables] of byKind) {
        // As for the floor above (R98, R109): a kind of a hundred names, such as lakes, takes its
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

    const median = (a: readonly number[]): number =>
      [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
    it("has great epidemics a median of 150 to 400 years apart", () => {
      console.log(`great epidemic intervals: ${[...intervals].sort((a, b) => a - b).join(" ")}`);
      expect(intervals.length).toBeGreaterThanOrEqual(5);
      expect(median(intervals)).toBeGreaterThanOrEqual(150);
      expect(median(intervals)).toBeLessThanOrEqual(400);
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

    it("has the carrack known on at least 6 of the 8 seeds, never before era 1 300", () => {
      expect(carracks.filter((c) => c.known).length).toBeGreaterThanOrEqual(6);
      for (const c of carracks) if (c.year >= 0) expect(c.year).toBeGreaterThanOrEqual(1300);
    });

    it("has 30 to 300 landmarks on each seed, 10 to 40 % of them in ruins (all seeds), every kind on 4 seeds", () => {
      for (const n of landmarks) {
        expect(n).toBeGreaterThanOrEqual(30);
        expect(n).toBeLessThanOrEqual(300);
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

    it("keeps every law under 60 % of a world's realms and each law on 4 seeds", () => {
      for (const share of topLaw) expect(share).toBeLessThanOrEqual(0.6);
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
