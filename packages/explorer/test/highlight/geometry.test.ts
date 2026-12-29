import { generateWorld, type FlatWorld } from "@palimpsest/core";
import { beforeAll, expect, test } from "vitest";
import { highlightOf, outlineChains } from "../../src/map/highlight/geometry.js";
import { buildOverlayScene, type OverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { createYearStates } from "../../src/state/year-state.js";
import { worldWith } from "../world-with.js";

let world: FlatWorld;
let scene: OverlayScene;
let states: (year: number) => ReturnType<ReturnType<typeof createYearStates>>;
let present: number;

beforeAll(() => {
  world = generateWorld({ seed: "e2e-history", size: "tiny" });
  scene = buildOverlayScene(world);
  states = createYearStates(world);
  present = world.society.history.years;
});

const ownedBy = (year: number, realm: number): number[] => {
  const owner = states(year).provinceOwner;
  const out: number[] = [];
  for (let p = 0; p < owner.length; p++) if (owner[p] === realm) out.push(p);
  return out;
};

test("outlines a realm by the chains with one side in it", () => {
  const state = states(present);
  const realms = world.society.history.realms.filter((r) => state.realmAlive[r.id] === 1);
  expect(realms.length).toBeGreaterThan(0);
  for (const r of realms) {
    const lit = highlightOf(world, scene, states, { kind: "realm", id: r.id }, present);
    const mine = (p: number): boolean => p >= 0 && state.provinceOwner[p] === r.id;
    const chains = lit.outlines[0]!.chains;
    for (const c of chains) {
      const { a, b } = scene.chains[c]!;
      expect(mine(a) !== mine(b), `realm ${r.id}, chain ${c}`).toBe(true);
    }
    const brute = scene.chains.filter(({ a, b }) => mine(a) !== mine(b)).length;
    expect(chains.length, `realm ${r.id}`).toBe(brute);
    expect(lit.outlines[0]!.dashed).toBe(false);
  }
});

test("dashes a realm not yet founded, at its founding year", () => {
  const r = world.society.history.realms.find((x) => x.founded > 0);
  expect(r, "a realm founded after year 0").toBeDefined();
  const lit = highlightOf(world, scene, states, { kind: "realm", id: r!.id }, 0);
  expect(lit.outlines[0]!.dashed).toBe(true);
  expect([...lit.outlines[0]!.chains]).toEqual([
    ...outlineChains(scene, ownedBy(r!.founded, r!.id)),
  ]);
});

test("draws a war's two sides in two inks with its battles", () => {
  const h = world.society.history;
  const battlesOf = (war: number): number =>
    h.events.filter((e) => e.type === "battle" && e.wars.includes(war)).length;
  const w = h.wars.find((x) => battlesOf(x.id) > 0);
  expect(w, "a war with a battle").toBeDefined();
  const lit = highlightOf(world, scene, states, { kind: "war", id: w!.id }, w!.started);
  expect(lit.outlines.map((o) => o.ink)).toEqual([0, 1]);
  expect(lit.crosses.length).toBe(battlesOf(w!.id));
  const [x0, y0, x1, y1] = lit.bounds!;
  for (const c of lit.crosses) {
    expect(c.x >= x0 && c.x <= x1 && c.y >= y0 && c.y <= y1).toBe(true);
  }
});

test("draws the way of a treasure up to the year, and dashes what nobody saw", () => {
  const moved = worldWith("tiny", (_, w) =>
    w.society.history.treasures.some((t) => new Set(t.stays.map((s) => s.settlement)).size > 2),
  );
  const map = buildOverlayScene(moved);
  const at = createYearStates(moved);
  const { treasures, years } = moved.society.history;
  const t = treasures.find((x) => new Set(x.stays.map((s) => s.settlement)).size > 2)!;
  const ref = { kind: "treasure", id: t.id } as const;
  expect(highlightOf(moved, map, at, ref, t.made).ways).toEqual([]);
  const lit = highlightOf(moved, map, at, ref, years);
  const moves = t.stays.filter((s, i) => i > 0 && s.settlement !== t.stays[i - 1]!.settlement);
  expect(lit.ways).toHaveLength(moves.length);
  lit.ways.forEach(({ dashed }, i) => {
    const before = t.stays[t.stays.indexOf(moves[i]!) - 1]!;
    expect(dashed).toBe(before.until < moves[i]!.from);
  });
  expect(lit.rings).toHaveLength(new Set(t.stays.map((s) => s.settlement)).size);
});
