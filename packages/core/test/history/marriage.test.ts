import { beforeAll, describe, expect, it } from "vitest";
import { partitionShares } from "../../src/history/dynasties";
import { stateAt } from "../../src/history/state";
import { ADULT_AGE, ageAt, type History } from "../../src/history/types";
import { generateWorld } from "../../src/world/generate";

/** The standard world, with its royal marriages, unions and dowries. */
let h: History;
beforeAll(() => {
  h = generateWorld({ seed: "palimpsest", size: "standard" }).society.history;
}, 60_000);

/** Whether someone of the dynasty ruled in `year`; a ruler may have founded it during the reign. */
const reigning = (dynasty: number, year: number): boolean =>
  h.reigns.some(
    (r) =>
      (r.dynasty === dynasty || h.characters.get(r.ruler)!.dynasty === dynasty) &&
      r.start <= year &&
      (r.end < 0 || r.end >= year),
  );

describe("marriages", () => {
  it("both partners are adults on the wedding year", () => {
    expect(h.marriages.length).toBeGreaterThan(100);
    for (const m of h.marriages) {
      for (const id of [m.husband, m.wife]) {
        expect(ageAt(h.characters.get(id)!, m.year), `marriage ${m.id}`).toBeGreaterThanOrEqual(
          ADULT_AGE,
        );
      }
    }
  });

  it("no one has two living spouses", () => {
    const open = new Map<number, number>();
    for (const m of h.marriages.filter((x) => x.ended < 0)) {
      for (const id of [m.husband, m.wife]) {
        expect(open.has(id), `${id} in marriages ${open.get(id)} and ${m.id}`).toBe(false);
        open.set(id, m.id);
      }
    }
  });

  it("a royal marriage links two ruling dynasties", () => {
    const royal = h.events.filter((e) => e.type === "royal-marriage");
    expect(royal.length).toBeGreaterThan(10);
    for (const e of royal) {
      const [husband, wife, hd, wd, treaty] = e.subjects.map((x) => x.id) as [
        number,
        number,
        number,
        number,
        number,
      ];
      expect(e.subjects.map((x) => x.kind)).toEqual([
        "character",
        "character",
        "dynasty",
        "dynasty",
        "treaty",
      ]);
      expect(hd).not.toBe(wd);
      const marriage = h.marriages.find(
        (m) => m.husband === husband && m.wife === wife && m.year === e.year,
      );
      expect(marriage?.treaty).toBe(treaty);
      expect(h.treaties[treaty]?.kind).toBe("marriage");
      expect(reigning(hd, e.year), `event ${e.id}`).toBe(true);
      expect(reigning(wd, e.year), `event ${e.id}`).toBe(true);
    }
  });

  it("dowry never cedes a capital province", () => {
    const dowries = h.events.filter((e) => e.type === "province-transferred");
    expect(dowries.length).toBeGreaterThan(0);
    for (const e of dowries) {
      const giver = e.realms[1]!;
      const before = stateAt(h, e.year - 1);
      const capital = h.settlements[before.realmCapital[giver]!]!;
      expect(e.provinces).not.toContain(capital.province);
    }
  });
});

describe("unions and partitions", () => {
  it("realm-inherited moves every province and ends one realm", () => {
    const unions = h.events.filter((e) => e.type === "realm-inherited");
    expect(unions.length).toBeGreaterThan(0);
    for (const e of unions) {
      const [keep, lost] = e.realms as [number, number];
      const before = stateAt(h, e.year - 1);
      const after = stateAt(h, e.year);
      expect(after.realmAlive[lost], `event ${e.id}`).toBe(0);
      expect(after.realmAlive[keep], `event ${e.id}`).toBe(1);
      for (let p = 0; p < before.provinceOwner.length; p++) {
        if (before.provinceOwner[p] === lost) expect(e.provinces).toContain(p);
        expect(after.provinceOwner[p]).not.toBe(lost);
      }
      expect(h.realms[lost]!.ended).toBe(e.year);
    }
  });

  it("partition gives each younger son a connected share", () => {
    // A 4 x 5 grid of provinces; the capital is in a corner.
    const W = 5;
    const H = 4;
    const start: number[] = [0];
    const adjacency: number[] = [];
    for (let p = 0; p < W * H; p++) {
      const [x, y] = [p % W, Math.floor(p / W)];
      const near = [
        [x, y - 1],
        [x - 1, y],
        [x + 1, y],
        [x, y + 1],
      ].filter(([a, b]) => a! >= 0 && a! < W && b! >= 0 && b! < H);
      adjacency.push(...near.map(([a, b]) => b! * W + a!).sort((a, b) => a - b));
      start.push(adjacency.length);
    }
    const provinces = Array.from({ length: W * H }, (_, i) => i);
    const shares = partitionShares(start, adjacency, provinces, 0, 3);
    expect(shares).toHaveLength(2);
    const seen = new Set<number>();
    for (const share of shares) {
      expect(share).toHaveLength(Math.floor(provinces.length / 3));
      expect(share).not.toContain(0);
      for (const p of share) {
        expect(seen.has(p)).toBe(false);
        seen.add(p);
      }
      const inShare = new Set(share);
      const reached = new Set([share[0]!]);
      for (const queue = [share[0]!]; queue.length > 0;) {
        const p = queue.shift()!;
        for (let i = start[p]!; i < start[p + 1]!; i++) {
          const q = adjacency[i]!;
          if (inShare.has(q) && !reached.has(q)) {
            reached.add(q);
            queue.push(q);
          }
        }
      }
      expect(reached.size, `share ${share.join(",")} is connected`).toBe(share.length);
    }
    expect(partitionShares(start, adjacency, provinces.slice(0, 11), 0, 3)).toEqual([]);
  });
});
