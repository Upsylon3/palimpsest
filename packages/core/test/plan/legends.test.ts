import { beforeAll, describe, expect, it } from "vitest";
import type { FlatWorld } from "../../src";
import { generateWorld } from "../../src";
import { familiesOf, type Family } from "../../src/plan/families";
import { legendsOf, type Legend } from "../../src/plan/legends";
import { createPlan, type Plan } from "../../src/plan/plan";
import { recordOf } from "../../src/plan/record";
import { createStreams } from "../../src/rng/streams";
import { CONDITIONS, SLOTS, tellLegends, type Told } from "../../src/text/legends";
import { inWords, plainText } from "../../src/text/parts";
import { characterName } from "../../src/text/entity";
import { placesOn } from "../../src/text/plan";
import { JOINED, OPENINGS, TABLES, TRACES, TURNS } from "../../src/text/tales";

interface Place {
  plan: Plan;
  families: Family[];
  legends: Legend[];
  told: Told[];
}

let world: FlatWorld;
let places: Place[];

/** A small world of many kinds of events: raids, sieges, floods, fires, new faiths. */
const SEED = "look-21";

beforeAll(() => {
  world = generateWorld({ seed: SEED, size: "tiny" });
  places = world.society.history.settlements
    .filter(({ id }) => Math.max(...recordOf(world, id).people) < 6000)
    .map(({ id }) => {
      const plan = createPlan(world, id);
      const streams = createStreams(`${SEED}/plan/${id}`);
      const families = familiesOf(world, plan, streams);
      const legends = legendsOf(world, plan, families, streams);
      return { plan, families, legends, told: tellLegends(world, plan, families, legends) };
    });
}, 120_000);

describe("the families of a settlement", () => {
  it("did what they are known for while they lived there, at events of the place", () => {
    const { events } = world.society.history;
    let deeds = 0;
    for (const { plan, families } of places)
      for (const f of families) {
        expect(f.from).toBeLessThan(f.to);
        for (const d of f.deeds) {
          deeds++;
          expect(d.year, `${f.name} ${d.kind}`).toBeGreaterThanOrEqual(f.from);
          expect(d.year, `${f.name} ${d.kind}`).toBeLessThanOrEqual(f.to);
          if (d.event < 0) continue;
          expect(events.get(d.event)!.year).toBeLessThanOrEqual(d.year);
          const { settlements, effects } = events.get(d.event)!;
          const here =
            settlements.includes(plan.settlement) ||
            effects.some((x) => x.kind === "damage" && x.settlement === plan.settlement) ||
            plan.works.some((w) => w.event === d.event);
          expect(here, `${f.name} ${d.kind}`).toBe(true);
        }
      }
    expect(deeds).toBeGreaterThan(50);
  });
});

describe("the legends of a settlement", () => {
  it("bend a real event that is old enough, and show what they made of it", () => {
    const h = world.society.history;
    let legends = 0;
    for (const { plan, legends: list, told } of places)
      list.forEach((legend, i) => {
        legends++;
        const tale = plainText(told[i]!.tale);
        const e = h.events.get(legend.event);
        const year = e?.year ?? plan.works.find((w) => w.of === legend.epidemic)!.from;
        expect(year).toBeLessThanOrEqual(h.years - 50);
        expect(plainText(told[i]!.record)).toContain(String(year));
        expect(legend.changes.length).toBeGreaterThan(0);
        expect(told[i]!.changed.length).toBeGreaterThan(0);
        for (const c of legend.changes) {
          if (c.kind === "swollen") expect(tale).toContain(inWords(c.n));
          if (c.kind === "moved")
            expect(tale).toContain(characterName(world, h.reigns[c.of]!.ruler));
        }
        expect(tale).toMatch(/^\p{Lu}.*[.?!]$/u);
        expect(tale).not.toMatch(/[{}]|undefined| {2}|\.\.|,\./);
      });
    expect(legends).toBeGreaterThan(20);
    const kinds = places.flatMap((p) => p.legends.map((l) => h.events.get(l.event)?.type));
    expect(kinds).toContain("raid");
  });

  it("are hardly ever the same in two places, nor alike by more than half", () => {
    const tales = places.flatMap(({ told }) => told.map((x) => x.shapes.join(" ")));
    const again = tales.filter((x, i) => tales.indexOf(x) !== i);
    expect(again.length / tales.length, again.join("; ")).toBeLessThan(0.05);
    const lines = places.map(({ told }) => new Set(told.flatMap((x) => x.shapes)));
    const alike: string[] = [];
    for (const [i, a] of lines.entries())
      for (const b of lines.slice(0, i)) {
        const same = [...a].filter((x) => b.has(x));
        if (same.length > Math.min(a.size, b.size) / 2) alike.push(same.join(", "));
      }
    // Two places with one short tale each can draw the same one.
    expect(alike.length, alike.join("; ")).toBeLessThanOrEqual(1);
  });

  it("ask only for what the teller knows", () => {
    const lines = [
      ...[...Object.values(OPENINGS), ...Object.values(TURNS)]
        .flat()
        .flatMap((x) => [x.say, x.thing, x.rite]),
      ...[...Object.values(TABLES), ...Object.values(JOINED)].flat(),
      ...TRACES,
    ];
    const known = new Set<string>([...SLOTS, ...Object.keys(TABLES), "who"]);
    const unknown = lines
      .flatMap((x) => [...x.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]!))
      .filter((x) => !x.includes("|"))
      .filter((x) =>
        x.startsWith("?") ? !(CONDITIONS as readonly string[]).includes(x.slice(1)) : !known.has(x),
      );
    expect(unknown).toEqual([]);
  });
});

describe("what a plan can be asked about", () => {
  it("has a name, a time and a reason, and no two gates share a name", () => {
    let gates = 0;
    for (const details of places) {
      const all = placesOn(world, details);
      expect(all.length).toBeGreaterThan(0);
      for (const { label, note, events, from, until } of all) {
        expect(label).toMatch(/^\p{Lu}/u);
        expect(note.length + events.length).toBeGreaterThan(0);
        expect(until).toBeGreaterThan(from);
        expect(plainText(...note)).not.toMatch(/undefined|NaN| {2}|\b[Aa] [aeio]/);
      }
      const { end } = details.plan;
      const names = all.filter((p) => /Gate$/.test(p.label) && p.until === end).map((p) => p.label);
      expect(new Set(names).size).toBe(names.length);
      gates += names.length;
    }
    expect(gates).toBeGreaterThan(12);
  });
});
