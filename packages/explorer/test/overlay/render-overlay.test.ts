import {
  generateWorld,
  meshFromData,
  stateAt,
  type FlatWorld,
  type YearState,
} from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { buildOverlayScene, type OverlayScene } from "../../src/map/overlay/overlay-scene.js";
import {
  TINTS,
  bandTint,
  landmarksFor,
  renderOverlayTile,
  stripOf,
  stripPolygon,
} from "../../src/map/overlay/render-overlay.js";
import { ROUTE_ALPHA, ROUTE_LEVEL, openRoutesIn } from "../../src/map/overlay/routes.js";
import { INK } from "../../src/map/atlas/palette.js";
import {
  RUIN_LEVEL,
  THIN_PX,
  TOWN_LEVEL,
  VILLAGE_LEVEL,
  chooseSymbols,
} from "../../src/map/overlay/symbols.js";
import { TILE_SIZE, baseScale, tileSizeKm, type TileKey } from "../../src/map/tiles.js";
import { fitCamera } from "../../src/map/camera.js";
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
          ops.push({
            name,
            args,
            fillStyle: props.fillStyle,
            strokeStyle: props.strokeStyle,
            globalAlpha: props.globalAlpha,
            lineWidth: props.lineWidth,
          });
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

/** A tile of the classic map. The painted one fills its washes by `Path2D`, which Node has not. */
const drawTile = (
  ctx: CanvasRenderingContext2D,
  scene: OverlayScene,
  world: FlatWorld,
  state: YearState,
  key: TileKey,
  dpr = 1,
): boolean => renderOverlayTile(ctx, scene, world, state, key, dpr, undefined, "classic");

function allTiles(world: FlatWorld, z: number): TileKey[] {
  const n = 2 ** z;
  const keys: TileKey[] = [];
  for (let ty = 0; ty < n; ty++) for (let tx = 0; tx < n; tx++) keys.push({ z, tx, ty });
  void world;
  return keys;
}

function sweep(world: FlatWorld, scene: OverlayScene, state: YearState, z: number): Op[] {
  const all: Op[] = [];
  for (const key of allTiles(world, z)) {
    const { ctx, ops } = recorder();
    drawTile(ctx, scene, world, state, key);
    all.push(...ops);
  }
  return all;
}

const isTintFill = (o: Op): boolean => o.name === "fill" && TINTS.includes(o.fillStyle as string);
/** The inked dotted realm borders: a stroke 1.2 px wide at 0.85 strength (a symbol's is at full strength). */
const isRealmBorder = (o: Op): boolean =>
  o.name === "stroke" && o.lineWidth === 1.2 && o.globalAlpha === 0.85;

/** Shoelace area of an x,y polygon: positive one way round, negative the other. */
function signedArea(poly: number[]): number {
  let a = 0;
  const n = poly.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += poly[2 * i]! * poly[2 * j + 1]! - poly[2 * j]! * poly[2 * i + 1]!;
  }
  return a / 2;
}

/** The same x,y points in the opposite order. */
function reversePoints(p: number[]): number[] {
  const out: number[] = [];
  for (let i = p.length / 2 - 1; i >= 0; i--) out.push(p[2 * i]!, p[2 * i + 1]!);
  return out;
}

describe("tint strips", () => {
  it("wind the same way on either side of a chain, so overlapping strips add up", () => {
    // A corner: the realm is on the left of one chain and on the right of the next.
    const chain = [0, 0, 40, 0, 80, 10];
    const onLeft = stripOf(chain, 1)!;
    const onRight = stripOf(reversePoints(chain), -1)!;
    for (const d of [1.5, 3, 4.5, 6]) {
      const a = signedArea(stripPolygon(onLeft, d));
      const b = signedArea(stripPolygon(onRight, d));
      expect(Math.sign(a)).not.toBe(0);
      expect(Math.sign(a)).toBe(Math.sign(b));
    }
    // A chain walked the other way with the realm on the other side is the same band of land.
    const long = [0, 0, 30, 5, 60, 0, 90, -10];
    const a = signedArea(stripPolygon(stripOf(long, 1)!, 6));
    const b = signedArea(stripPolygon(stripOf(reversePoints(long), -1)!, 6));
    expect(Math.sign(a)).toBe(Math.sign(b));
    expect(Math.abs(a)).toBeCloseTo(Math.abs(b), 3);
    // An opposite-side strip of the same chain is on the other side but still winds the same way.
    const c = signedArea(stripPolygon(stripOf(long, -1)!, 6));
    expect(Math.sign(c)).toBe(Math.sign(a));
  });
});

describe("renderOverlayTile", () => {
  let world: FlatWorld;
  let scene: OverlayScene;
  let present: YearState;
  beforeAll(() => {
    world = generateWorld({ seed: "palimpsest", size: "tiny" });
    scene = buildOverlayScene(world);
    present = stateAt(world.society.history, world.society.history.years);
  });

  it("draws no realm before there is one (year 0)", () => {
    const ops = sweep(world, scene, stateAt(world.society.history, 0), 3);
    expect(ops.filter(isTintFill)).toHaveLength(0);
    expect(ops.filter(isRealmBorder)).toHaveLength(0);
  });

  it("draws tint bands and ink borders for the realms alive at the present, in their tints only", () => {
    const ops = sweep(world, scene, present, 3);
    const tints = new Set(ops.filter(isTintFill).map((o) => o.fillStyle));
    expect(tints.size).toBeGreaterThan(0);
    const alive = new Set<string>();
    present.realmAlive.forEach((a, r) => {
      if (a === 1) alive.add(TINTS[scene.realmTint[r]!]!);
    });
    for (const t of tints) expect(alive.has(t as string)).toBe(true);
    expect(ops.filter(isRealmBorder).length).toBeGreaterThan(0);
  });

  it("sizes borders in CSS px: a tile for a dpr-2 screen draws them twice as wide and long", () => {
    const key = allTiles(world, 3).find((k) => {
      const { ctx, ops } = recorder();
      drawTile(ctx, scene, world, present, k);
      return ops.some(isRealmBorder);
    })!;
    const at = (dpr: number): Op[] => {
      const { ctx, ops } = recorder();
      drawTile(ctx, scene, world, present, key, dpr);
      return ops;
    };
    const one = at(1);
    const two = at(2);
    // (A wider margin may take in more chains, so there can be more of them, not other ones.)
    const borderWidths = (ops: Op[]): Set<unknown> =>
      new Set(
        ops.filter((o) => o.name === "stroke" && o.globalAlpha === 0.85).map((o) => o.lineWidth),
      );
    expect([...borderWidths(one)]).toEqual([1.2]);
    expect([...borderWidths(two)]).toEqual([2.4]);
    const dashes = (ops: Op[]): number[][] =>
      ops.filter((o) => o.name === "setLineDash").map((o) => o.args[0] as number[]);
    const twice = dashes(one).map((d) => d.map((x) => 2 * x));
    expect(dashes(two)).toEqual(expect.arrayContaining(twice));
  });

  it("draws only the realm that is alive: one realm, one tint; a dead owner, nothing", () => {
    const owners = new Map<number, number>();
    present.provinceOwner.forEach((r) => {
      if (r >= 0) owners.set(r, (owners.get(r) ?? 0) + 1);
    });
    const [realm] = [...owners.entries()].sort((a, b) => b[1] - a[1])[0]!;
    const only: YearState = {
      ...present,
      provinceOwner: present.provinceOwner.map((r) => (r === realm ? r : -1)),
      realmAlive: present.realmAlive.map((_, r) => (r === realm ? 1 : 0)),
    };
    const ops = sweep(world, scene, only, 3);
    const tints = new Set(ops.filter(isTintFill).map((o) => o.fillStyle));
    expect(tints).toEqual(new Set([TINTS[scene.realmTint[realm]!]]));
    expect(ops.filter(isRealmBorder).length).toBeGreaterThan(0);

    const dead: YearState = { ...only, realmAlive: only.realmAlive.map(() => 0) };
    const none = sweep(world, scene, dead, 3);
    expect(none.filter(isTintFill)).toHaveLength(0);
    expect(none.filter(isRealmBorder)).toHaveLength(0);
  });

  it("draws exactly the chosen symbols and the volcanoes of each tile, at their places", () => {
    const z = 3;
    const dims = { width: world.geography.mesh.width, height: world.geography.mesh.height };
    const scale = baseScale(dims) * 2 ** z;
    const km = tileSizeKm(z, dims);
    const wanted = chooseSymbols(
      world.society.history.settlements,
      scene.settlementXY,
      present,
      z,
      scale,
    );
    expect(wanted.length).toBeGreaterThan(0);
    // Landmarks are drawn the same way (a translate, then the symbol), from level 2.
    const marks = landmarksFor(scene, world, present, z, scale);
    expect(marks.length).toBeGreaterThan(0);
    const volcanoes = Array.from(world.geography.volcanoes, (c) => ({
      x: scene.spotXY[2 * c]!,
      y: scene.spotXY[2 * c + 1]!,
    }));
    expect(volcanoes.length).toBeGreaterThan(0);
    const near = (p: { x: number; y: number }, x: number, y: number): boolean =>
      Math.abs(p.x - x) < 0.01 && Math.abs(p.y - y) < 0.01;
    const drawn = new Set<number>();
    const drawnMarks = new Set<number>();
    const drawnVolcanoes = new Set<number>();
    for (const key of allTiles(world, z)) {
      const { ctx, ops } = recorder();
      drawTile(ctx, scene, world, present, key);
      for (const o of ops) {
        if (o.name !== "translate") continue;
        const x = (o.args[0] as number) / scale + key.tx * km;
        const y = (o.args[1] as number) / scale + key.ty * km;
        const mark = marks.find((l) => near(l, x, y));
        if (mark !== undefined) {
          drawnMarks.add(mark.id);
          continue;
        }
        const volcano = volcanoes.findIndex((v) => near(v, x, y));
        if (volcano >= 0) {
          drawnVolcanoes.add(volcano);
          continue;
        }
        const hit = wanted.find((s) => near(s, x, y));
        expect(hit, `a symbol at ${x},${y} that was not chosen`).toBeDefined();
        drawn.add(hit!.id);
      }
    }
    expect(drawn).toEqual(new Set(wanted.map((s) => s.id)));
    expect(drawnMarks).toEqual(new Set(marks.map((l) => l.id)));
    expect(drawnVolcanoes.size).toBe(volcanoes.length);
  });
});

/** A route's ink: a stroke in the ink colour at the routes' strength. */
const isRouteStroke = (o: Op): boolean =>
  o.name === "stroke" && o.strokeStyle === INK && o.globalAlpha === ROUTE_ALPHA;

describe("routes and vassals on the overlay", () => {
  let world: FlatWorld;
  let scene: OverlayScene;
  let present: YearState;
  beforeAll(() => {
    world = generateWorld({ seed: "palimpsest", size: "tiny" });
    scene = buildOverlayScene(world);
    present = stateAt(world.society.history, world.society.history.years);
  });

  it("routes layer draws only open routes at the year", () => {
    const h = world.society.history;
    const g = world.geography;
    const mesh = meshFromData(g.mesh);
    expect(scene.routes.lines).toHaveLength(h.routes.length);
    // Roads keep to the land and ships to the water, but for the ends, which lie on the shore.
    scene.routes.lines.forEach(({ roads, ships }, id) => {
      if (h.routes[id]!.mode === "sea") expect(roads).toHaveLength(0);
      else expect(roads.length).toBeGreaterThan(0);
      for (const [pieces, land] of [
        [roads, 1],
        [ships, 0],
      ] as const) {
        for (const piece of pieces) {
          for (let i = 2; i < piece.length - 2; i += 2) {
            const cell = mesh.cellAt(piece[i]!, piece[i + 1]!);
            expect(g.isLand[cell], `route ${id} at ${piece[i]} ${piece[i + 1]}`).toBe(land);
          }
        }
      }
    });
    const open = h.routes.map((_, id) => id).filter((id) => present.routeActive[id] === 1);
    expect(open.length).toBeGreaterThan(0);
    const all = openRoutesIn(scene.routes, present, 0, 0, g.mesh.width, g.mesh.height, 0);
    expect(all).toEqual(open);

    // None before a route opens, none below the second level, and fewer with fewer open.
    const before = stateAt(h, 0);
    expect([...before.routeActive].every((a) => a === 0)).toBe(true);
    expect(sweep(world, scene, before, ROUTE_LEVEL).filter(isRouteStroke)).toHaveLength(0);
    expect(sweep(world, scene, present, ROUTE_LEVEL - 1).filter(isRouteStroke)).toHaveLength(0);
    const now = sweep(world, scene, present, ROUTE_LEVEL).filter(isRouteStroke).length;
    expect(now).toBeGreaterThan(0);
    const one: YearState = {
      ...present,
      routeActive: present.routeActive.map((a, id) => (id === all[0] ? a : 0)),
    };
    const fewer = sweep(world, scene, one, ROUTE_LEVEL).filter(isRouteStroke).length;
    expect(fewer).toBeGreaterThan(0);
    expect(fewer).toBeLessThan(now);
  });

  it("vassal tint uses the overlord colour", () => {
    const alive = [...present.realmAlive].flatMap((a, r) => (a === 1 ? [r] : []));
    const tintOf = (r: number): string => TINTS[scene.realmTint[r]!]!;
    // A realm whose tint no other living realm shares, so each fill of it is that realm's band.
    const vassal = alive.find((r) => alive.every((o) => o === r || tintOf(o) !== tintOf(r)));
    expect(vassal, "a living realm with a tint of its own").toBeDefined();
    const lord = alive.find((r) => tintOf(r) !== tintOf(vassal!))!;
    const free = sweep(world, scene, present, 3);
    expect(free.some((o) => isTintFill(o) && o.fillStyle === tintOf(vassal!))).toBe(true);

    const overlord = Int32Array.from(present.realmOverlord);
    overlord[vassal!] = lord;
    const bound: YearState = { ...present, realmOverlord: overlord };
    expect(bandTint(scene, bound, vassal!)).toBe(scene.realmTint[lord]);
    const ops = sweep(world, scene, bound, 3);
    expect(ops.some((o) => isTintFill(o) && o.fillStyle === tintOf(vassal!))).toBe(false);
    // The hatched inner edge: clipped strokes in the overlord's tint.
    expect(ops.some((o) => o.name === "clip")).toBe(true);
    expect(ops.some((o) => o.name === "stroke" && o.strokeStyle === tintOf(lord))).toBe(true);

    // A dead overlord leaves the vassal its own colour.
    const dead: YearState = {
      ...bound,
      realmAlive: present.realmAlive.map((a, r) => (r === lord ? 0 : a)),
    };
    expect(bandTint(scene, dead, vassal!)).toBe(scene.realmTint[vassal!]);
  });
});

describe("chooseSymbols", () => {
  let world: FlatWorld;
  let scene: OverlayScene;
  beforeAll(() => {
    world = generateWorld({ seed: "palimpsest", size: "tiny" });
    scene = buildOverlayScene(world);
  });
  const scaleOf = (z: number): number =>
    baseScale({ width: world.geography.mesh.width, height: world.geography.mesh.height }) * 2 ** z;
  const choose = (year: number, z: number) =>
    chooseSymbols(
      world.society.history.settlements,
      scene.settlementXY,
      stateAt(world.society.history, year),
      z,
      scaleOf(z),
    );

  it("shows only settlements that stand, and ruins only after they were abandoned", () => {
    const h = world.society.history;
    const state = stateAt(h, h.years);
    for (const s of choose(h.years, 11)) {
      expect(state.settlementAlive[s.id]).toBe(1);
      expect(s.kind).not.toBe("ruin");
    }
    // None of a tiny world's settlements is abandoned in 400 years, so the ruins are tried on a
    // few made-up ones: founded in 10, 20 and 30, the first two abandoned in 50 and 60.
    const made = [
      { founded: 10, abandoned: 50 },
      { founded: 20, abandoned: 60 },
      { founded: 30, abandoned: -1 },
    ].map((r, id) => ({
      id,
      nameId: id,
      province: 0,
      cell: 0,
      people: 0,
      names: [{ year: r.founded, nameId: id }],
      ...r,
    }));
    const xy = Float32Array.from([100, 100, 300, 100, 500, 100]);
    const at = (year: number) => {
      const alive = Uint8Array.from(
        made.map((m) => (m.founded <= year && (m.abandoned < 0 || m.abandoned > year) ? 1 : 0)),
      );
      return {
        year,
        settlementAlive: alive,
        settlementRole: Uint8Array.from([1, 0, 2]),
        settlementPopulation: Float32Array.from([300, 100, 2000]),
        realmAlive: new Uint8Array(0),
        realmCapital: new Int32Array(0),
        provinceOwner: new Int32Array(0),
        provincePopulation: new Float32Array(0),
      } as unknown as YearState;
    };
    const kinds = (year: number, z: number): Record<number, string> =>
      Object.fromEntries(chooseSymbols(made, xy, at(year), z, 50).map((s) => [s.id, s.kind]));
    expect(kinds(9, 11)).toEqual({});
    expect(kinds(10, 11)).toEqual({ 0: "town" });
    expect(kinds(49, 11)).toEqual({ 0: "town", 1: "village", 2: "city" });
    expect(kinds(50, 11)).toEqual({ 0: "ruin", 1: "village", 2: "city" });
    expect(kinds(60, 11)).toEqual({ 0: "ruin", 1: "ruin", 2: "city" });
    expect(kinds(400, 11)).toEqual({ 0: "ruin", 1: "ruin", 2: "city" });
    // Ruins appear from level 3, not before.
    expect(kinds(60, RUIN_LEVEL - 1)).toEqual({ 2: "city" });
    expect(kinds(60, RUIN_LEVEL)).toEqual({ 0: "ruin", 1: "ruin", 2: "city" });
  });

  it("shows cities always, towns from level 2 and villages from level 4", () => {
    const h = world.society.history;
    const kinds = (z: number): Set<string> => new Set(choose(h.years, z).map((s) => s.kind));
    // A realm's seat shows at every level, whatever its size (below): the others follow the levels.
    const others = (z: number): Set<string> =>
      new Set(
        choose(h.years, z)
          .filter((s) => !s.capital)
          .map((s) => s.kind),
      );
    expect(
      choose(h.years, 0)
        .filter((s) => s.kind === "town")
        .every((s) => s.capital),
    ).toBe(true);
    expect(others(0).has("town")).toBe(false);
    expect(others(0).has("village")).toBe(false);
    expect(TOWN_LEVEL).toBe(2);
    expect(RUIN_LEVEL).toBe(3);
    expect(VILLAGE_LEVEL).toBe(4);
    expect(others(TOWN_LEVEL).has("village")).toBe(false);
    expect(kinds(TOWN_LEVEL).has("town")).toBe(true);
    expect(kinds(VILLAGE_LEVEL).has("village")).toBe(true);
    for (let z = 0; z <= 5; z++) {
      for (const s of choose(h.years, z)) {
        if (s.kind === "town" && !s.capital) expect(z).toBeGreaterThanOrEqual(TOWN_LEVEL);
        if (s.kind === "village" && !s.capital) expect(z).toBeGreaterThanOrEqual(VILLAGE_LEVEL);
      }
    }
  });

  it("keeps one symbol per 24 x 24 px, the more populous winning, at every level", () => {
    const h = world.society.history;
    const state = stateAt(h, h.years);
    const seats = new Set(state.realmCapital.filter((_, r) => state.realmAlive[r] === 1));
    for (let z = 0; z <= 6; z++) {
      const scale = scaleOf(z);
      const out = choose(h.years, z);
      for (let i = 0; i < out.length; i++) {
        for (let j = i + 1; j < out.length; j++) {
          const dx = Math.abs(out[i]!.x - out[j]!.x) * scale;
          const dy = Math.abs(out[i]!.y - out[j]!.y) * scale;
          // Seats are never thinned.
          if (!out[i]!.capital && !out[j]!.capital) {
            expect(Math.max(dx, dy)).toBeGreaterThanOrEqual(THIN_PX);
          }
        }
      }
      // A living settlement of an allowed kind that was dropped has a chosen neighbour within
      // 24 px that is at least as populous.
      const chosen = new Map(out.map((s) => [s.id, s]));
      h.settlements.forEach((_s, id) => {
        // Seats crowd each other out by a rule of their own (the next test).
        if (state.settlementAlive[id] !== 1 || chosen.has(id) || seats.has(id)) return;
        const role = state.settlementRole[id]!;
        if (role === 0 && z < VILLAGE_LEVEL) return;
        if (role === 1 && z < TOWN_LEVEL) return;
        const x = scene.settlementXY[2 * id]!;
        const y = scene.settlementXY[2 * id + 1]!;
        const winner = out.find(
          (o) =>
            Math.max(Math.abs(o.x - x), Math.abs(o.y - y)) * scale < THIN_PX &&
            (o.capital ||
              (o.kind === "ruin" ? 0 : state.settlementPopulation[o.id]!) >=
                state.settlementPopulation[id]!),
        );
        expect(winner, `settlement ${id} at level ${z}`).toBeDefined();
      });
    }
  });

  it("shows a realm's seat however near another settlement, but of two crowded seats only the larger realm's", () => {
    const made = [0, 1, 2].map((id) => ({
      id,
      nameId: id,
      province: 0,
      cell: 0,
      people: 0,
      names: [{ year: 0, nameId: id }],
      founded: 1,
      abandoned: -1,
    }));
    // 0 and 1 are seats 3 km apart (a few px at level 0), 2 is a bigger city beside them.
    const xy = Float32Array.from([100, 100, 103, 100, 101, 102]);
    const state = {
      year: 10,
      settlementAlive: Uint8Array.from([1, 1, 1]),
      settlementRole: Uint8Array.from([0, 0, 2]),
      settlementPopulation: Float32Array.from([50, 40, 5000]),
      realmAlive: Uint8Array.from([1, 1]),
      realmCapital: Int32Array.from([0, 1]),
      // Realm 1 holds more people, so its seat wins where the two crowd each other.
      provinceOwner: Int32Array.from([0, 1]),
      provincePopulation: Float32Array.from([100, 900]),
    } as unknown as YearState;
    const at = (level: number) =>
      chooseSymbols(made, xy, state, level, 0.05 * 2 ** level).map((s) => s.id);
    // 3 km is 0.15 px at level 0 and 7.5 px at level 4: one seat. At level 11 it is 307 px: both.
    for (const level of [0, 4]) expect(at(level)).toEqual([1]);
    expect(at(11)).toEqual(expect.arrayContaining([0, 1]));
  });

  it("marks the capital of every living realm that is shown", () => {
    const h = world.society.history;
    const state = stateAt(h, h.years);
    const out = choose(h.years, 11);
    const capitals = new Set(out.filter((s) => s.capital).map((s) => s.id));
    state.realmAlive.forEach((alive, r) => {
      if (alive === 1) expect(capitals.has(state.realmCapital[r]!), `realm ${r}`).toBe(true);
    });
    for (const id of capitals) expect(state.settlementAlive[id]).toBe(1);
  });
});

// The real budget (16 ms an overlay tile, rasterised) is checked in the browser, in the e2e
// "overlay tile budget" test; this one only guards the geometry work against a slow regression,
// so it runs only in the slow suite (HISTORY_SLOW=1).
describe.skipIf(process.env.HISTORY_SLOW !== "1")(
  "the overlay tile geometry on a standard world",
  () => {
    it("builds the paths of every fit-zoom tile of a 1280 x 800 window quickly, first draw", () => {
      const world = generateWorld({ seed: "palimpsest", size: "standard" });
      const scene = buildOverlayScene(world);
      const state = stateAt(world.society.history, world.society.history.years);
      const dims = { width: world.geography.mesh.width, height: world.geography.mesh.height };
      const vp = { widthCss: 1280, heightCss: 800, dpr: 1 };
      const tiles = visibleTiles(fitCamera(dims, vp), vp, dims);
      expect(tiles.length).toBeGreaterThan(3);
      let worst = 0;
      for (const key of tiles) {
        const { ctx } = recorder();
        const t0 = performance.now();
        drawTile(ctx, scene, world, state, key);
        worst = Math.max(worst, performance.now() - t0);
      }
      expect(TILE_SIZE).toBe(256);
      // A recording context does no raster work, so a tile takes a few ms. The bound is three
      // times the browser's budget because the whole suite runs in parallel and a busy machine
      // stretches a first draw; the 16 ms budget itself is asserted in the browser.
      expect(worst).toBeLessThanOrEqual(48);
    }, 120_000);
  },
);
