import { generateWorld, stateAt, type World, type YearState } from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { fitCamera } from "../../src/map/camera.js";
import { buildOverlayScene, type OverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { GOOD_KINDS } from "../../src/map/overlay/good-kinds.js";
import { TINTS } from "../../src/map/overlay/palette.js";
import { renderOverlayTile } from "../../src/map/overlay/render-overlay.js";
import { legendOf } from "../../src/map/overlay/legend.js";
import { LEGEND_MAX } from "../../src/map/overlay/tints.js";
import { viewColouring } from "../../src/map/overlay/views.js";
import { visibleTiles } from "../../src/map/tiles.js";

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

let world: World;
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

  it("faith legend by followers", () => {
    const faith = viewColouring("faith", world, scene, present);
    const followers = new Map<number, number>();
    present.provinceReligion.forEach((r, p) => {
      if (r >= 0) followers.set(r, (followers.get(r) ?? 0) + present.provincePopulation[p]!);
    });
    expect(followers.size).toBeGreaterThan(1);
    const legend = legendOf(faith, world, present);
    expect(legend.note).toBeNull();
    expect(legend.entries).toHaveLength(Math.min(LEGEND_MAX, followers.size));
    expect(legend.more).toBe(followers.size - legend.entries.length);
    const shown = legend.entries.map((e) => {
      expect(e.ref?.kind).toBe("religion");
      expect(e.colour).toBe(faith.colourOf(e.ref!.id));
      return followers.get(e.ref!.id)!;
    });
    expect(shown).toEqual([...shown].sort((a, b) => b - a));
    const fewest = Math.min(...shown);
    for (const [id, n] of followers) {
      if (!legend.entries.some((e) => e.ref!.id === id)) expect(n).toBeLessThanOrEqual(fewest);
    }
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
    expect(empty).toEqual({ entries: [], more: 0, note: "No faith yet" });
  });
});
