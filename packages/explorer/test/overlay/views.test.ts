import { generateWorld, stateAt, type FlatWorld, type YearState } from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { fitCamera } from "../../src/map/camera.js";
import { buildOverlayScene, type OverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { GOOD_KINDS } from "../../src/map/overlay/good-kinds.js";
import { TINTS } from "../../src/map/overlay/palette.js";
import { renderOverlayTile } from "../../src/map/overlay/render-overlay.js";
import { legendOf } from "../../src/map/overlay/legend.js";
import { onlyEntry, STEPS, viewColouring } from "../../src/map/overlay/views.js";
import { groupLoops } from "../../src/map/overlay/wash.js";
import { visibleTiles } from "../../src/map/tiles.js";
import { wealthIn } from "../../src/state/province-figures.js";
import { isUnder } from "../../src/state/year-state.js";

interface Op {
  name: string;
  args: unknown[];
  fillStyle: unknown;
  strokeStyle: unknown;
  globalAlpha: unknown;
  lineWidth: unknown;
}

/** A 2D context that only records what is called on it, with the style in force at the time. */
function recorder(): { ctx: CanvasRenderingContext2D; ops: Op[] } {
  const ops: Op[] = [];
  const props: Record<string, unknown> = {
    fillStyle: "#000",
    strokeStyle: "#000",
    globalAlpha: 1,
    lineWidth: 1,
  };
  const ctx = new Proxy(
    {},
    {
      get(_t, name: string) {
        if (name in props) return props[name];
        return (...args: unknown[]) => {
          ops.push({ name, args, ...(props as Omit<Op, "name" | "args">) });
        };
      },
      set(_t, name: string, value: unknown) {
        props[name] = value;
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;
  return { ctx, ops };
}

let world: FlatWorld;
let scene: OverlayScene;
let present: YearState;

beforeAll(() => {
  world = generateWorld({ seed: "palimpsest", size: "standard" });
  scene = buildOverlayScene(world);
  present = stateAt(world.society.history, world.society.history.years);
}, 120_000);

describe("map views", () => {
  it("the political view draws exactly as before", () => {
    const dims = { width: world.geography.mesh.width, height: world.geography.mesh.height };
    const vp = { widthCss: 1280, heightCss: 800, dpr: 1 };
    const tiles = visibleTiles(fitCamera(dims, vp), vp, dims);
    expect(tiles.length).toBeGreaterThan(3);
    const political = viewColouring("political", world, scene, present);
    for (const key of tiles) {
      const before = recorder();
      const after = recorder();
      renderOverlayTile(before.ctx, scene, world, present, key, 1, undefined, "classic");
      renderOverlayTile(after.ctx, scene, world, present, key, 1, political, "classic");
      expect(after.ops, `tile ${key.z}/${key.tx}/${key.ty}`).toEqual(before.ops);
    }
  });

  it("touching faiths differ", () => {
    const faith = viewColouring("faith", world, scene, present);
    const p = world.provinces;
    const clashes = new Set<string>();
    let borders = 0;
    for (let a = 0; a < p.provinces.length; a++) {
      expect(faith.groupOf(a)).toBe(present.provinceReligion[a]);
      for (let i = p.adjacencyStart[a]!; i < p.adjacencyStart[a + 1]!; i++) {
        const b = p.adjacency[i]!;
        const fa = faith.groupOf(a);
        const fb = faith.groupOf(b);
        if (fa < 0 || fb < 0 || fa === fb) continue;
        borders++;
        if (faith.colourOf(fa) === faith.colourOf(fb))
          clashes.add(`${Math.min(fa, fb)}/${Math.max(fa, fb)}`);
      }
    }
    expect(borders).toBeGreaterThan(0);
    expect(clashes.size).toBeLessThanOrEqual(2);
    for (let f = 0; f < world.society.history.religions.length; f++) {
      expect(TINTS).toContain(faith.colourOf(f));
    }
  });

  it("the trade view draws routes at level 0", () => {
    const key = { z: 0, tx: 0, ty: 0 };
    const isRoute = (o: Op): boolean =>
      o.name === "stroke" && GOOD_KINDS.some((k) => k.ink === o.strokeStyle);
    const politicalOps = recorder();
    renderOverlayTile(politicalOps.ctx, scene, world, present, key, 1, undefined, "classic");
    expect(politicalOps.ops.filter(isRoute)).toHaveLength(0);
    const trade = recorder();
    renderOverlayTile(
      trade.ctx,
      scene,
      world,
      present,
      key,
      1,
      viewColouring("trade", world, scene, present),
      "classic",
    );
    expect(trade.ops.filter(isRoute).length).toBeGreaterThan(0);
    // Realms are faded: no tint bands, only their (thinner) borders.
    expect(trade.ops.some((o) => o.name === "fill" && TINTS.includes(o.fillStyle as string))).toBe(
      false,
    );
  });

  it("the land view covers all the land with its climates, listed by how much each has", () => {
    const land = viewColouring("land", world, scene, present);
    const areasOf = (chains: OverlayScene["chains"], groupOf: (region: number) => number) =>
      [...groupLoops(chains, groupOf)].map(([group, loops]): [group: number, km2: number] => {
        let km2 = 0;
        for (const { points: p } of loops)
          for (let i = 0; i + 3 < p.length; i += 2)
            km2 += (p[i]! * p[i + 3]! - p[i + 2]! * p[i + 1]!) / 2;
        return [group, Math.abs(km2)];
      });
    const areas = areasOf(scene.climates.chains, land.groupOf);
    const all = areas.reduce((sum, [, km2]) => sum + km2, 0);
    // As much land as the provinces have between them, on the same coasts.
    expect(all / areasOf(scene.chains, () => 0)[0]![1]).toBeCloseTo(1, 3);

    const { entries } = legendOf(land, world, present);
    expect(entries.map((e) => e.id).sort()).toEqual(areas.map(([climate]) => climate).sort());
    for (const [climate, km2] of areas) {
      const { text, aside } = entries.find((e) => e.id === climate)!;
      const share = (100 * km2) / all;
      if (aside === "under 1%") expect(share, text).toBeLessThan(1.5);
      else expect(Math.abs(Number.parseInt(aside!) - share), text).toBeLessThan(1.5);
    }
    const shares = entries.map((e) => Number.parseInt(e.aside!) || 0);
    expect(shares).toEqual([...shares].sort((a, b) => b - a));
  });

  it("the wealth view ranks provinces, by what a person has or by what all have", () => {
    const wealth = wealthIn(world, present);
    const perStep: number[][] = [];
    for (const by of ["person", "all"] as const) {
      const view = viewColouring("wealth", world, scene, present, by);
      const best = Array.from({ length: STEPS }, () => -Infinity);
      const worst = Array.from({ length: STEPS }, () => Infinity);
      const many = Array.from({ length: STEPS }, () => 0);
      present.provincePopulation.forEach((people, p) => {
        const step = view.groupOf(p);
        expect(step >= 0, `province ${p}`).toBe(people > 0);
        if (step < 0) return;
        best[step] = Math.max(best[step]!, wealth[by][p]!);
        worst[step] = Math.min(worst[step]!, wealth[by][p]!);
        many[step]!++;
      });
      for (let s = 1; s < STEPS; s++) expect(best[s]).toBeLessThan(worst[s - 1]!);
      const legend = legendOf(view, world, present);
      expect(legend.entries.map((e) => e.text)).toEqual([
        "Richest fifth",
        "Second fifth",
        "Middle fifth",
        "Fourth fifth",
        "Poorest fifth",
      ]);
      perStep.push(many);
    }
    // The two are not the same map, and each is cut in fifths, but for those that are alike.
    const [person, all] = (["person", "all"] as const).map((by) =>
      viewColouring("wealth", world, scene, present, by),
    );
    const moved = [...present.provincePopulation.keys()].filter(
      (p) => person!.groupOf(p) !== all!.groupOf(p),
    );
    expect(moved.length).toBeGreaterThan(20);
    const peopled = present.provincePopulation.filter((n) => n > 0).length;
    for (const n of perStep.flat()) expect(Math.abs(n - peopled / STEPS)).toBeLessThan(15);
  });

  it("faith legend by followers", () => {
    const faith = viewColouring("faith", world, scene, present);
    const followers = new Map<number, number>();
    present.provinceReligion.forEach((r, p) => {
      if (r >= 0) followers.set(r, (followers.get(r) ?? 0) + present.provincePopulation[p]!);
    });
    expect(followers.size).toBeGreaterThan(1);
    const legend = legendOf(faith, world, present);
    expect(legend.note).toBeNull();
    expect(legend.entries).toHaveLength(followers.size);
    const shown = legend.entries.map((e) => {
      expect(e.ref?.kind).toBe("religion");
      expect(e.colour).toBe(faith.colourOf(e.ref!.id));
      return followers.get(e.ref!.id)!;
    });
    expect(shown).toEqual([...shown].sort((a, b) => b - a));
    // Year 0 already has the first peoples' folk faiths; with no faith held, the legend says so
    // rather than showing an empty box.
    const start = stateAt(world.society.history, 0);
    expect(
      legendOf(viewColouring("faith", world, scene, start), world, start).entries.length,
    ).toBeGreaterThan(0);
    const none = {
      ...start,
      provinceReligion: new Int32Array(start.provinceReligion.length).fill(-1),
    };
    const empty = legendOf(viewColouring("faith", world, scene, none), world, none);
    expect(empty).toEqual({ entries: [], note: "No faith yet", foot: null });
  });

  it("leaves a chosen realm its colour, with its vassals, and lists it in every year", () => {
    const h = world.society.history;
    const political = viewColouring("political", world, scene, present);
    const [first] = legendOf(political, world, present).entries;
    const alone = onlyEntry(political, first!.id);
    present.provinceOwner.forEach((owner, p) => {
      const isIts = owner >= 0 && isUnder(present, owner, first!.id);
      expect(alone.groupOf(p), `province ${p}`).toBe(isIts ? political.groupOf(p) : -1);
    });
    // Before it was founded it is listed all the same, last and with nothing.
    const before = stateAt(h, h.realms[first!.id]!.founded - 1);
    const then = legendOf(
      viewColouring("political", world, scene, before),
      world,
      before,
      first!.id,
    );
    expect(then.entries.at(-1)).toMatchObject({ id: first!.id, aside: "none this year" });
  });
});
