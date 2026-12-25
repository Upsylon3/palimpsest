import { beforeAll, describe, expect, it } from "vitest";
import {
  CONTACT,
  INNOVATION,
  INNOVATIONS,
  eraYear,
  innovationEdge,
  requirementsMet,
} from "../../src/history/innovations";
import type { History } from "../../src/history/types";
import { battleOdds } from "../../src/history/war";
import { generateWorld } from "../../src/world/generate";

describe("the era clock", () => {
  it("eraYear stretches long histories only", () => {
    expect(eraYear(3000, 3000)).toBe(1500);
    expect(eraYear(1500, 3000)).toBe(750);
    expect(eraYear(300, 400)).toBe(300);
    expect(eraYear(1500, 1500)).toBe(1500);
  });

  it("lists every requirement before the innovation that needs it", () => {
    INNOVATIONS.forEach((def, i) => {
      for (const r of def.requires) expect(INNOVATION[r], `${def.id} needs ${r}`).toBeLessThan(i);
    });
  });
});

describe("castle odds and gunpowder", () => {
  const edge = (o: Partial<Parameters<typeof innovationEdge>[0]>): number =>
    innovationEdge({
      mountedAttacker: false,
      holderAttacks: false,
      castle: false,
      enemyGunpowder: false,
      bastion: false,
      ...o,
    });

  it("helps the holder with castles, half as much against gunpowder, fully again with bastions", () => {
    expect(battleOdds(1, 1, 1)).toBe(0.5);
    expect(battleOdds(1, 1, 1, edge({ castle: true }))).toBeCloseTo(0.4, 10);
    expect(battleOdds(1, 1, 1, edge({ castle: true, enemyGunpowder: true }))).toBeCloseTo(0.45, 10);
    expect(
      battleOdds(1, 1, 1, edge({ castle: true, enemyGunpowder: true, bastion: true })),
    ).toBeCloseTo(0.4, 10);
    // An attacker fighting in its own province is the holder.
    expect(battleOdds(1, 1, 1, edge({ castle: true, holderAttacks: true }))).toBeCloseTo(0.6, 10);
  });

  it("gives mounted herders the edge in attack, and keeps the odds in [0, 1]", () => {
    expect(battleOdds(1, 1, 1, edge({ mountedAttacker: true }))).toBeCloseTo(0.6, 10);
    expect(battleOdds(1, 0, 1, edge({ mountedAttacker: true }))).toBe(1);
    expect(battleOdds(0, 1, 1, edge({ castle: true }))).toBe(0);
  });
});

/** How a realm learns something otherwise than from one that knows it. */
const TOLD: ReadonlySet<string> = new Set([
  "learned-from-book",
  "secret-married",
  "craftsmen-taken",
  "craftsmen-fled",
]);

/** Every innovation effect in the log, with what its realm knew just before it. */
function learned(h: History): {
  year: number;
  realm: number;
  i: number;
  before: number;
  type: string;
  source: number;
  sourceKnew: boolean;
  told: boolean;
}[] {
  const bits = new Map<number, number>();
  const out: ReturnType<typeof learned> = [];
  for (const e of h.events) {
    for (const f of e.effects) {
      if (f.kind !== "innovation") continue;
      const before = bits.get(f.realm) ?? 0;
      const c = e.causes.find((x) => x.kind === "condition" && x.code === "contact");
      const source = c !== undefined && c.kind === "condition" ? c.realm : -1;
      out.push({
        year: e.year,
        realm: f.realm,
        i: f.innovation,
        before,
        type: e.type,
        source,
        sourceKnew: source >= 0 && ((bits.get(source) ?? 0) & (1 << f.innovation)) !== 0,
        told: e.causes.some((x) => x.kind === "condition" && TOLD.has(x.code)),
      });
      bits.set(f.realm, before | (1 << f.innovation));
    }
  }
  return out;
}

/** A tiny world of 1 500 years, where most innovations appear and spread. */
describe("innovations on a tiny world of 1 500 years", () => {
  let h: History;
  beforeAll(() => {
    h = generateWorld({ seed: "a", size: "tiny", historyYears: 1500 }).society.history;
  });

  it("nothing is adopted before its era", () => {
    const all = learned(h);
    expect(all.length).toBeGreaterThan(20);
    for (const x of all) {
      expect(eraYear(x.year, 1500), INNOVATIONS[x.i]!.id).toBeGreaterThanOrEqual(
        INNOVATIONS[x.i]!.era,
      );
    }
    // Each first appearance is the first event of its innovation.
    h.innovations.forEach((r, i) => {
      const first = all.find((x) => x.i === i);
      expect(first?.year ?? -1).toBe(r.year);
      if (first !== undefined) expect(first.type).toBe("innovation-appeared");
    });
  });

  it("requirements come first", () => {
    for (const x of learned(h))
      expect(requirementsMet(x.before, x.i), INNOVATIONS[x.i]!.id).toBe(true);
  });

  it("adoption follows contact", () => {
    const adopted = learned(h).filter((x) => x.type === "innovation-adopted");
    expect(adopted.length).toBeGreaterThan(10);
    // The realm it came from knew it already, unless it came out of a book or with someone.
    for (const x of adopted)
      expect(x.sourceKnew || x.told, `${INNOVATIONS[x.i]!.id} in ${x.year}`).toBe(true);
    const kinds = new Set(
      h.events
        .filter((e) => e.type === "innovation-adopted")
        .flatMap((e) => e.causes.map((c) => (c.kind === "condition" ? c.value : -1))),
    );
    expect(kinds.has(CONTACT.border)).toBe(true);
  });
});

describe("the era clock on short and long histories", () => {
  it("leaves 400-year worlds in their early era, with no compass", () => {
    for (const seed of ["a", "b", "inv-2"]) {
      const h = generateWorld({ seed, size: "tiny" }).society.history;
      expect(h.innovations[INNOVATION.compass]!.year, seed).toBe(-1);
      expect(
        h.innovations
          .filter((r) => r.year >= 0)
          .every((r) => INNOVATIONS[r.innovation]!.era <= 400),
      ).toBe(true);
    }
  });

  it("brings the carrack after year 2 600 on a 3 000-year world, when it comes", () => {
    const h = generateWorld({ seed: "a", size: "tiny", historyYears: 3000 }).society.history;
    const carrack = h.innovations[INNOVATION.carrack]!.year;
    expect(carrack === -1 || carrack > 2600).toBe(true);
  });
});
