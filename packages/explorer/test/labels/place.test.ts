import {
  displayName,
  findRanges,
  generateWorld,
  meshFromData,
  stateAt,
  type EntityRef,
  type FlatMeshData,
  type FlatWorld,
  type YearState,
} from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import type { Camera, Viewport } from "../../src/map/camera.js";
import { drawLabels, drawnBox, visibleLabels } from "../../src/map/labels/draw-labels.js";
import {
  labelCandidates,
  realmWordings,
  type LabelCandidate,
  type LabelKind,
} from "../../src/map/labels/candidates.js";
import { bestChord, buildLabelSites, OCEAN_SPAN_KM } from "../../src/map/labels/sites.js";
import {
  labelBoxes,
  modelMeasure,
  placeLabels,
  symbolBox,
  type PlacedLabel,
  type TextMeasure,
} from "../../src/map/labels/place.js";
import { buildAtlasScene } from "../../src/map/atlas/scene.js";
import { buildOverlayScene, type OverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { labelStep, placeAt } from "../../src/map/labels/at.js";
import { SYMBOL_RADIUS } from "../../src/map/overlay/symbols.js";
import { SYMBOL_AIR } from "../../src/map/labels/candidates.js";
import { baseScale, tileLevel } from "../../src/map/tiles.js";

type Box = readonly [number, number, number, number];
const overlaps = (a: Box, b: Box): boolean =>
  a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

const SETTLEMENTS: readonly LabelKind[] = ["capital", "city", "town", "village"];

let world: FlatWorld;
let scene: OverlayScene;
let dims: { width: number; height: number };

beforeAll(() => {
  world = generateWorld({ seed: "palimpsest", size: "standard" });
  scene = buildOverlayScene(world, buildAtlasScene(world));
  dims = { width: world.geography.mesh.width, height: world.geography.mesh.height };
}, 120_000);

const present = (): number => world.society.history.years;
const stateOf = (year: number): YearState => stateAt(world.society.history, year);

function candidate(over: Partial<LabelCandidate>): LabelCandidate {
  return {
    kind: "town",
    text: "Sample",
    x: 100,
    y: 100,
    angle: 0,
    size: 12,
    priority: 50,
    ref: { kind: "settlement", id: 0 },
    anchorRadius: 0,
    ...over,
  };
}

describe("labels on a standard world", () => {
  // Every check below runs at levels 0 to 4, at the present and at year 500.
  const CASES = (["present", 500] as const).flatMap((which) =>
    [0, 1, 2, 3, 4].map((level) => {
      const label = `year ${which}, level ${level}`;
      const run = (): { cands: LabelCandidate[]; placed: PlacedLabel[] } => {
        const year = which === "present" ? present() : which;
        const cands = labelCandidates(world, scene, stateOf(year), level);
        return { cands, placed: placeLabels(cands, level, baseScale(dims)) };
      };
      return { level, label, run };
    }),
  );

  it("places no two boxes on top of each other", () => {
    for (const { label, run } of CASES) {
      const { placed } = run();
      expect(placed.length, label).toBeGreaterThan(0);
      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          expect(
            overlaps(placed[i]!.box, placed[j]!.box),
            `${label}: ${placed[i]!.text} / ${placed[j]!.text}`,
          ).toBe(false);
        }
      }
    }
  });

  it("never drops a capital for a lesser label", () => {
    for (const { level, label, run } of CASES) {
      const { cands, placed } = run();
      const symbols = cands.filter((c) => SETTLEMENTS.includes(c.kind));
      const key = (c: { kind: string; ref: EntityRef }): string => `${c.kind}/${c.ref.id}`;
      const kept = new Set(placed.map(key));
      for (const c of cands) {
        if (c.kind !== "capital" || c.text === "" || kept.has(key(c))) continue;
        // Dropped: every position it tried is taken by a label at least as important, by
        // another settlement's symbol, or the name is wider than its place allows.
        const boxes = labelBoxes(c, level, baseScale(dims));
        if (boxes.length === 0) continue;
        for (const box of boxes) {
          const blockedByLabel = placed.some(
            (p) => p.priority >= c.priority && overlaps(p.box, box),
          );
          const blockedBySymbol = symbols.some(
            (s) => s.ref.id !== c.ref.id && overlaps(symbolBox(s, level, baseScale(dims)), box),
          );
          expect(blockedByLabel || blockedBySymbol, `${label}: ${c.text} at ${box}`).toBe(true);
        }
      }
    }
  });

  it("names only what exists in the year", () => {
    const society = world.society;
    for (const year of [0, 100, 500, present()]) {
      const state = stateOf(year);
      const coined = (id: number): number => society.names[id]?.coinedYear ?? Infinity;
      for (const level of [0, 2, 4]) {
        for (const c of labelCandidates(world, scene, state, level)) {
          if (c.text === "") continue;
          const f = society.features;
          switch (c.kind) {
            case "continent":
              expect(coined(f.landmass[c.ref.id]!)).toBeLessThanOrEqual(year);
              break;
            case "water":
              expect(coined(f.waterBody[c.ref.id]!)).toBeLessThanOrEqual(year);
              break;
            case "lake":
              expect(coined(f.lake[c.ref.id]!)).toBeLessThanOrEqual(year);
              break;
            case "river":
              expect(coined(f.river[c.ref.id]!)).toBeLessThanOrEqual(year);
              break;
            case "province":
              expect(coined(f.province[c.ref.id]!)).toBeLessThanOrEqual(year);
              break;
            case "range":
              expect(coined(f.range[c.ref.id]!)).toBeLessThanOrEqual(year);
              break;
            case "realm":
              expect(state.realmAlive[c.ref.id]).toBe(1);
              break;
            default:
              expect(state.settlementAlive[c.ref.id], `${c.text} in ${year}`).toBe(1);
          }
        }
      }
    }
  });

  it("names every living realm by its government in the year, inside the realm", () => {
    const year = present();
    const state = stateOf(year);
    const cands = labelCandidates(world, scene, state, 1);
    const realms = cands.filter((c) => c.kind === "realm");
    expect(realms.length).toBeGreaterThan(0);
    const mesh = meshFromData(world.geography.mesh);
    for (const c of realms) {
      expect(c.text).toBe(displayName(world, c.ref, year).toUpperCase());
      expect(c.priority).toBeGreaterThan(
        Math.max(...cands.filter((o) => o.kind !== "realm").map((o) => o.priority)) - 1e-9,
      );
      // On its land, or on a lake or a neighbour's corner one cell wide in the middle of it.
      const cell = mesh.cellAt(c.x, c.y);
      if (world.geography.hydrology.lakeOf[cell]! >= 0) continue;
      const { neighborStart, neighborList } = world.geography.mesh;
      const near = neighborList.slice(neighborStart[cell], neighborStart[cell + 1]);
      const owners = [cell, ...near].map(
        (at) => state.provinceOwner[world.provinces.provinceOf[at]!],
      );
      expect(owners).toContain(c.ref.id);
    }
  });

  it("makes a bigger realm's name larger", () => {
    const state = stateOf(present());
    const realms = labelCandidates(world, scene, state, 6).filter((c) => c.kind === "realm");
    const sizes = new Set(realms.map((r) => r.size));
    expect(sizes.size).toBeGreaterThan(1);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(10);
  });

  it("shows rivers from level 2, provinces from level 3, towns from level 2 and villages from level 4", () => {
    const state = stateOf(present());
    const kinds = (level: number): Set<string> =>
      new Set(
        labelCandidates(world, scene, state, level)
          .filter((c) => c.text !== "")
          .map((c) => c.kind),
      );
    expect(kinds(1).has("river")).toBe(false);
    expect(kinds(2).has("river")).toBe(true);
    expect(kinds(2).has("province")).toBe(false);
    expect(kinds(3).has("province")).toBe(true);
    expect(kinds(1).has("town")).toBe(false);
    expect(kinds(2).has("town")).toBe(true);
    expect(kinds(3).has("village")).toBe(false);
    expect(kinds(4).has("village")).toBe(true);
    expect(kinds(0).has("capital")).toBe(true);
    expect(kinds(0).has("realm")).toBe(true);
    expect(kinds(0).has("water")).toBe(true);
  });

  it("keeps a river's text along the river and upright", () => {
    const state = stateOf(present());
    const rivers = labelCandidates(world, scene, state, 3).filter((c) => c.kind === "river");
    expect(rivers.length).toBeGreaterThan(0);
    for (const r of rivers) {
      expect(Math.abs(r.angle)).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
    }
  });

  it("range label is placed along the axis", () => {
    const state = stateOf(present());
    const ranges = labelCandidates(world, scene, state, 2).filter((c) => c.kind === "range");
    const named = [...world.society.features.range].filter((n) => n >= 0).length;
    expect(ranges.length).toBeGreaterThan(0);
    expect(ranges).toHaveLength(named);
    const { rangeOf, start, cells } = findRanges(world);
    const mesh = meshFromData(world.geography.mesh);
    const lake = labelCandidates(world, scene, state, 2).find((c) => c.kind === "lake");
    for (const r of ranges) {
      const id = r.ref.id;
      expect(r.text).toBe(r.text.toUpperCase());
      // On the range itself, upright, and as important as a lake.
      expect(rangeOf[mesh.cellAt(r.x, r.y)]).toBe(id);
      expect(Math.abs(r.angle)).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
      if (lake !== undefined)
        expect(Math.floor(r.priority / 10)).toBe(Math.floor(lake.priority / 10));
      // The cells spread along the name's direction at least as far as across it.
      const along: number[] = [];
      const across: number[] = [];
      for (let i = start[id]!; i < start[id + 1]!; i++) {
        const dx = world.geography.mesh.x[cells[i]!]! - r.x;
        const dy = world.geography.mesh.y[cells[i]!]! - r.y;
        along.push(dx * Math.cos(r.angle) + dy * Math.sin(r.angle));
        across.push(-dx * Math.sin(r.angle) + dy * Math.cos(r.angle));
      }
      const spread = (v: number[]): number => Math.max(...v) - Math.min(...v);
      expect(spread(along)).toBeGreaterThanOrEqual(spread(across));
      expect(r.extent).toBeCloseTo(spread(along), 0);
    }
  });

  it("names a wide ocean more than once, never twice in one place", () => {
    // The same world with its land under water: every row of the ocean runs right across it.
    const g = world.geography;
    const none = new Int32Array(g.mesh.cellCount).fill(-1);
    const drowned: FlatWorld = {
      ...world,
      geography: {
        ...g,
        isLand: new Uint8Array(g.mesh.cellCount),
        waterBodyOf: new Int32Array(g.mesh.cellCount),
        hydrology: { ...g.hydrology, lakeOf: none },
      },
    };
    const { seaChordX: x, seaChordY: y } = buildLabelSites(drowned);
    expect(x.length).toBeGreaterThan(1);
    for (let i = 0; i < x.length; i++) {
      for (let j = 0; j < i; j++) {
        expect(Math.hypot(x[i]! - x[j]!, y[i]! - y[j]!)).toBeGreaterThan(OCEAN_SPAN_KM / 2);
      }
    }
  });

  it("names an ocean once on a small screen, and again where there is room", () => {
    const names = [0, 1, 2].map((k) =>
      candidate({ kind: "water", text: "Ocean", x: 1000 + 1600 * k, y: 1000, priority: 90 - k }),
    );
    const drawn = (scale: number): number => placeLabels(names, 0, 1, modelMeasure, scale).length;
    expect([0.08, 0.2, 0.4].map(drawn)).toEqual([1, 2, 3]);
  });

  it("gives a settlement four positions beside its symbol, clear of it", () => {
    const state = stateOf(present());
    const base = baseScale(dims);
    const cities = labelCandidates(world, scene, state, 3).filter(
      (c) => (c.kind === "city" || c.kind === "capital") && c.text !== "",
    );
    expect(cities.length).toBeGreaterThan(0);
    for (const c of cities.slice(0, 20)) {
      const boxes = labelBoxes(c, 3, base);
      expect(boxes).toHaveLength(4);
      const sym = symbolBox(c, 3, base);
      for (const b of boxes) expect(overlaps(b, sym)).toBe(false);
    }
  });
});

// Timing checks run only in the slow suite (HISTORY_SLOW=1); the browser test "label placement
// budget" asserts the same budget with real text on every run.
describe.skipIf(process.env.HISTORY_SLOW !== "1")("the placement budget on a fresh world", () => {
  it("takes at most 30 ms cold (the best of three) and warm (the median of five), and 90 ms at worst", () => {
    // What is cold here is the year: each cold run builds a fresh year state (inside the timer)
    // and so the realms' places and the candidates; the overlay scene holds the world's own
    // places (built in the worker), so it is not timed. The code itself is warm: other tests in
    // this file have already run it. Warm runs place the same year again.
    const fresh = generateWorld({ seed: "label-cold", size: "standard" });
    const freshScene = buildOverlayScene(fresh, buildAtlasScene(fresh));
    const d = { width: fresh.geography.mesh.width, height: fresh.geography.mesh.height };
    const fit = Math.min(1280 / d.width, 800 / d.height);
    const level = tileLevel(fit, 1, d);
    const years = fresh.society.history.years;
    let count = 0;
    const cold = (): number => {
      const t0 = performance.now();
      const state = stateAt(fresh.society.history, years);
      count = placeAt(fresh, freshScene, state, level, 1, fit).length;
      return performance.now() - t0;
    };
    const coldRuns = [cold(), cold(), cold()];
    const state = stateAt(fresh.society.history, years);
    placeAt(fresh, freshScene, state, level, 1, fit);
    const warmRuns = Array.from({ length: 5 }, () => {
      const t0 = performance.now();
      placeAt(fresh, freshScene, state, level, 1, fit);
      return performance.now() - t0;
    });
    const best = Math.min(...coldRuns);
    const median = [...warmRuns].sort((a, b) => a - b)[2]!;
    const note = `cold ${coldRuns.map((t) => t.toFixed(1)).join(", ")} ms, warm ${warmRuns.map((t) => t.toFixed(1)).join(", ")} ms`;
    expect(count).toBeGreaterThan(10);
    expect(best, note).toBeLessThanOrEqual(30);
    expect(median, note).toBeLessThanOrEqual(30);
    expect(Math.max(...coldRuns, ...warmRuns), note).toBeLessThanOrEqual(90);
  }, 120_000);
});

describe("labels at other pixel ratios", () => {
  const fitOf = (w: number, h: number): number => Math.min(w / dims.width, h / dims.height);
  const realmsPlaced = (w: number, h: number, dpr: number): string[] => {
    const s = fitOf(w, h);
    const level = tileLevel(s, dpr, dims);
    const state = stateOf(present());
    return placeAt(world, scene, state, level, dpr, s)
      .filter((p) => p.kind === "realm")
      .map((p) => p.text)
      .sort();
  };

  it("names the same realms at fit on a dpr 2 screen as on a dpr 1 screen of the same CSS size", () => {
    // All but a few, one in ten at the most (in twelve worlds up to two of some twenty): a name may
    // just fit on one screen and just not on the other, and where no tile level fits the pixels, at
    // 1.5, the symbols are drawn larger.
    const sameAs = (a: string[], b: string[]): void => {
      const odd = [a.filter((x) => !b.includes(x)), b.filter((x) => !a.includes(x))];
      const most = Math.ceil(b.length / 10);
      expect(Math.max(...odd.map((names) => names.length)), odd.join(", ")).toBeLessThanOrEqual(
        most,
      );
    };
    const one = realmsPlaced(1280, 800, 1);
    expect(one.length).toBeGreaterThan(6);
    sameAs(realmsPlaced(1280, 800, 2), one);
    sameAs(realmsPlaced(1280, 800, 1.5), one);
    sameAs(realmsPlaced(800, 600, 2), realmsPlaced(800, 600, 1));
  });

  it("keeps clear of a symbol as large as it is drawn, in CSS px, at dpr 1, 1.5 and 2", () => {
    const state = stateOf(present());
    for (const s of [fitOf(1280, 800), 0.6, 2.2]) {
      for (const dpr of [1, 1.5, 2]) {
        const level = tileLevel(s, dpr, dims);
        const at = labelStep(s).scale;
        const cands = labelCandidates(world, scene, state, level, dpr, at).filter(
          (c) => c.kind === "city" || c.kind === "capital",
        );
        expect(cands.length).toBeGreaterThan(0);
        // A city is drawn dpr times its CSS size into a tile, then scaled by (camera scale x dpr /
        // the level's scale) and by 1 / dpr: its radius on screen in CSS px.
        const drawn = (SYMBOL_RADIUS.city * s * dpr) / (baseScale(dims) * 2 ** level);
        const city = cands.find((c) => c.kind === "city");
        if (city !== undefined) {
          expect(city.anchorRadius - SYMBOL_AIR).toBeGreaterThanOrEqual(drawn - 1e-9);
          expect(city.anchorRadius - SYMBOL_AIR).toBeLessThanOrEqual(drawn * 1.2);
        }
      }
    }
  });

  it("names the continent and the big realms at fit", () => {
    // The realm names of this world are long enough that none fits at the 800 x 600 level.
    const place = (w: number, h: number) => {
      const s = fitOf(w, h);
      return placeAt(world, scene, stateOf(present()), tileLevel(s, 1, dims), 1, s);
    };
    expect(place(1280, 800).some((p) => p.kind === "continent")).toBe(true);
    expect(place(1100, 700).filter((p) => p.kind === "realm").length).toBeGreaterThan(0);
  });
});

describe("placeLabels", () => {
  const base = 0.1;

  it("lets the more important label win a collision", () => {
    const a = candidate({
      kind: "river",
      text: "Alpha",
      priority: 90,
      ref: { kind: "river", id: 1 },
    });
    const b = candidate({
      kind: "river",
      text: "Beta",
      priority: 40,
      ref: { kind: "river", id: 2 },
    });
    const placed = placeLabels([b, a], 3, base);
    expect(placed.map((p) => p.text)).toEqual(["Alpha"]);
  });

  it("moves a settlement's label to the next of its four positions", () => {
    const town = candidate({ kind: "town", text: "Town", priority: 40, anchorRadius: 6 });
    const boxes = labelBoxes(town, 3, base);
    expect(boxes).toHaveLength(4);
    const first = placeLabels([town], 3, base)[0]!;
    expect(first.box).toEqual(boxes[0]);
    const blocker = candidate({
      kind: "river",
      text: "Town",
      priority: 90,
      x: (boxes[0]![0] + boxes[0]![2]) / 2,
      y: (boxes[0]![1] + boxes[0]![3]) / 2,
      ref: { kind: "river", id: 1 },
    });
    const placed = placeLabels([town, blocker], 3, base);
    const t = placed.find((p) => p.kind === "town")!;
    expect(t.box).toEqual(boxes[1]);
  });

  it("drops a name wider than the room it has", () => {
    const tight = candidate({ kind: "realm", text: "A VERY LONG REALM NAME", extent: 1, size: 14 });
    expect(placeLabels([tight], 3, base)).toHaveLength(0);
    const roomy = candidate({ kind: "realm", text: "ROOMY", extent: 10_000, size: 14 });
    expect(placeLabels([roomy], 3, base)).toHaveLength(1);
  });
});

describe("drawLabels", () => {
  interface Call {
    name: string;
    args: unknown[];
    font: unknown;
  }
  function recorder(): { ctx: CanvasRenderingContext2D; calls: Call[] } {
    const calls: Call[] = [];
    const props: Record<string, unknown> = {
      font: "",
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
    };
    const ctx = new Proxy(
      {},
      {
        get(_t, name: string) {
          if (name in props) return props[name];
          return (...args: unknown[]) => {
            calls.push({ name, args, font: props.font });
          };
        },
        set(_t, name: string, value: unknown) {
          props[name] = value;
          return true;
        },
      },
    ) as unknown as CanvasRenderingContext2D;
    return { ctx, calls };
  }

  const vp: Viewport = { widthCss: 400, heightCss: 300, dpr: 2 };
  const camera: Camera = { centerX: 100, centerY: 100, scale: 1 };
  const placed: PlacedLabel = {
    ...candidate({
      kind: "realm",
      text: "ALPHA",
      x: 100,
      y: 100,
      size: 14,
      ref: { kind: "realm", id: 1 },
    }),
    box: [80, 92, 120, 108],
    scale: 1,
    width: 60,
    lines: ["ALPHA"],
    options: [{ lines: ["ALPHA"], size: 14, width: 60 }],
  };
  const rect = (l: number, t: number, r: number, b: number): DOMRectReadOnly =>
    ({
      left: l,
      top: t,
      right: r,
      bottom: b,
      x: l,
      y: t,
      width: r - l,
      height: b - t,
    }) as DOMRectReadOnly;
  const texts = (calls: Call[]): unknown[] =>
    calls.filter((c) => c.name === "fillText").map((c) => c.args[0]);

  it("draws a label at its place, in CSS px", () => {
    const { ctx, calls } = recorder();
    drawLabels(ctx, [placed], camera, [], vp);
    expect(texts(calls)).toEqual(["ALPHA"]);
    const fill = calls.find((c) => c.name === "fillText")!;
    expect(String(fill.font)).toContain("14px");
    expect(String(fill.font)).toContain("italic");
  });

  it("skips a label that meets an exclusion rectangle", () => {
    const { ctx, calls } = recorder();
    drawLabels(ctx, [placed], camera, [rect(190, 140, 215, 160)], vp);
    expect(texts(calls)).toEqual([]);
  });

  it("draws a label that only comes near an exclusion", () => {
    const { ctx, calls } = recorder();
    drawLabels(ctx, [placed], camera, [rect(0, 0, 100, 50)], vp);
    expect(texts(calls)).toEqual(["ALPHA"]);
  });

  it("draws a label the window's edge cuts, and leaves it to the canvas to clip", () => {
    const { ctx, calls } = recorder();
    drawLabels(ctx, [placed], { ...camera, centerX: 100 - 190 + 10 }, [], vp);
    expect(texts(calls)).toEqual(["ALPHA"]);
  });

  it("does not draw a label that is off the screen", () => {
    const { ctx, calls } = recorder();
    drawLabels(ctx, [placed], { ...camera, centerX: 5000 }, [], vp);
    expect(texts(calls)).toEqual([]);
  });

  it("draws a two-line name one line above the other, centred on its place", () => {
    const { ctx, calls } = recorder();
    const two: PlacedLabel = { ...placed, lines: ["KINGDOM OF", "ALPHA"] };
    drawLabels(ctx, [two], camera, [], vp);
    const fills = calls.filter((c) => c.name === "fillText");
    expect(fills.map((c) => c.args[0])).toEqual(["KINGDOM OF", "ALPHA"]);
    const [upper, lower] = fills.map((c) => c.args[2] as number);
    expect(lower! - upper!).toBeCloseTo(14 * 1.15, 5);
    expect(upper! + lower!).toBeCloseTo(0, 5);
  });

  describe("which names are drawn (visibleLabels)", () => {
    // The label is 60 px wide at (200, 150) on screen, 16.1 px tall.
    const named = (over: Partial<PlacedLabel>): PlacedLabel => ({ ...placed, ...over });

    it("slides a realm's name sideways to clear a control, and draws it there", () => {
      const control = [rect(216, 100, 300, 200)];
      const drawn = visibleLabels([placed], camera, control, vp);
      expect(drawn).toHaveLength(1);
      expect(drawn[0]!.sx).toBeLessThan(200);
      expect(drawn[0]!.sx).toBeGreaterThanOrEqual(200 - 0.3 * 60 - 1e-9);
      expect(drawn[0]!.sy).toBe(150);
      // drawLabels paints exactly what visibleLabels says.
      const { ctx, calls } = recorder();
      drawLabels(ctx, [placed], camera, control, vp);
      const translate = calls.find((c) => c.name === "translate")!;
      expect(translate.args).toEqual([drawn[0]!.sx, drawn[0]!.sy]);
    });

    it("slides a name up or down by up to a line, and not by more", () => {
      const below = visibleLabels([placed], camera, [rect(100, 100, 300, 154)], vp);
      expect(below).toHaveLength(1);
      expect(Math.abs(below[0]!.sy - 150)).toBeLessThanOrEqual(14 * 1.15 + 1e-9);
      expect(visibleLabels([placed], camera, [rect(100, 100, 300, 190)], vp)).toEqual([]);
    });

    it("does not draw a name that no slide clears and that has no other place", () => {
      expect(visibleLabels([placed], camera, [rect(190, 100, 300, 200)], vp)).toEqual([]);
    });

    it("does not slide a settlement's name: it is skipped where it meets a control", () => {
      const town = named({ kind: "town", lines: ["ALPHA"] });
      // The same control a realm's name slides away from.
      expect(visibleLabels([town], camera, [rect(216, 100, 300, 200)], vp)).toEqual([]);
      expect(visibleLabels([town], camera, [rect(240, 100, 300, 200)], vp)).toHaveLength(1);
    });

    it("moves a name to another place of its realm, shrunk to the room there, when the controls hide it", () => {
      const control = [rect(100, 120, 300, 180)];
      // World (100, 40) is screen (200, 90): 60 km wide there, 60 px at this scale.
      const spot = { x: 100, y: 40, extent: 60 };
      const moved = visibleLabels([named({ spots: [spot] })], camera, control, vp);
      expect(moved).toHaveLength(1);
      expect(moved[0]!.sy).toBeCloseTo(90, 5);
      expect(moved[0]!.size).toBeCloseTo(14 * 0.98, 5);
      // A place too narrow for the name even at its smallest size is no place.
      const narrow = visibleLabels(
        [named({ spots: [{ ...spot, extent: 30 }] })],
        camera,
        control,
        vp,
      );
      expect(narrow).toEqual([]);
    });

    it("tries the name's other wordings at a spot", () => {
      const control = [rect(100, 120, 300, 180)];
      const spot = { x: 100, y: 40, extent: 40 };
      const short = { lines: ["AB"], size: 14, width: 25 };
      const moved = visibleLabels(
        [named({ spots: [spot], options: [...placed.options, short] })],
        camera,
        control,
        vp,
      );
      expect(moved).toHaveLength(1);
      expect(moved[0]!.lines).toEqual(["AB"]);
    });

    it("does not draw a lesser name that a moved name covers, and keeps the others", () => {
      const control = [rect(100, 120, 300, 180)];
      const spot = { x: 100, y: 40, extent: 60 };
      const under = named({
        kind: "town",
        lines: ["Under"],
        text: "Under",
        x: 100,
        y: 40,
        width: 30,
      });
      const away = named({
        kind: "town",
        lines: ["Away"],
        text: "Away",
        x: 100,
        y: 200,
        width: 30,
      });
      const drawn = visibleLabels([named({ spots: [spot] }), under, away], camera, control, vp);
      expect(drawn.map((d) => d.label.text)).toEqual(["ALPHA", "Away"]);
    });

    it("slides a realm's name only where its whole box stays in the realm, trying shorter wordings first", () => {
      // The control pushes the name left; the realm ends 12 px left of the name's left edge
      // (screen x 158), so the full name cannot slide far enough, but the short one can.
      const control = [rect(216, 100, 300, 200)];
      const inRealm = (_realm: number, x: number): boolean => x >= 70 - 12;
      const short = { lines: ["AB"], size: 14, width: 20 };
      const p = named({ options: [...placed.options, short] });
      const drawn = visibleLabels([p], camera, control, vp, inRealm);
      expect(drawn).toHaveLength(1);
      expect(drawn[0]!.lines).toEqual(["AB"]);
      // Without the realm test the full name slides as before.
      expect(visibleLabels([p], camera, control, vp)[0]!.lines).toEqual(placed.lines);
      // A realm too small for any wording there drops the name.
      expect(visibleLabels([p], camera, control, vp, () => false)).toEqual([]);
    });

    it("moves a realm's name along its own land, past a control that covers half the realm", () => {
      // World x is screen x less 100: the realm runs from screen x 40 to 260, and all of it right
      // of 150 is under the control.
      const control = [rect(150, 60, 400, 240)];
      const inRealm = (_realm: number, x: number): boolean => x >= -60 && x <= 160;
      const drawn = visibleLabels([placed], camera, control, vp, inRealm);
      expect(drawn).toHaveLength(1);
      const box = drawnBox(drawn[0]!);
      expect(box.right).toBeLessThan(150);
      expect(box.left).toBeGreaterThanOrEqual(40);
      expect(drawn[0]!.size).toBe(placed.size);
      // A realm with too little land beside the control stays unnamed.
      expect(visibleLabels([placed], camera, control, vp, (_r, x) => x >= 20)).toEqual([]);
    });

    it("lets a moved realm name reach over the coast, but not over another realm", () => {
      // The realm begins at screen x 90, and all right of 150 is under the control: the name has
      // to be set smaller, unless its left end may lie on what is west of the realm.
      const control = [rect(150, 60, 400, 240)];
      const beside = (west: null | false) => (_realm: number, x: number) => x >= -10 || west;
      const [over] = visibleLabels([placed], camera, control, vp, beside(null));
      const [kept] = visibleLabels([placed], camera, control, vp, beside(false));
      expect(over!.sx).toBeGreaterThanOrEqual(90);
      expect(drawnBox(over!).left).toBeLessThan(90);
      expect(drawnBox(kept!).left).toBeGreaterThanOrEqual(90);
      expect(kept!.size).toBeLessThan(over!.size);
    });

    it("does not move a name onto the place of another realm's name", () => {
      const control = [rect(100, 120, 300, 180)];
      const spot = { x: 100, y: 40, extent: 60 };
      const other = named({
        text: "OTHER",
        lines: ["OTHER"],
        x: 100,
        y: 40,
        ref: { kind: "realm", id: 9 },
      });
      const drawn = visibleLabels([named({ spots: [spot] }), other], camera, control, vp);
      expect(drawn.map((d) => d.label.text)).toEqual(["OTHER"]);
    });
  });
});

describe("a realm's wordings", () => {
  it("writes a realm in full, then without its form, then over two lines at the form", () => {
    expect(realmWordings("KINGDOM OF THATSJEMXO", "Thatsjemxo")).toEqual([
      ["KINGDOM OF THATSJEMXO"],
      ["THATSJEMXO"],
      ["KINGDOM OF", "THATSJEMXO"],
    ]);
    expect(realmWordings("HAMZAUNES EMPIRE", "Hamzaunes")).toEqual([
      ["HAMZAUNES EMPIRE"],
      ["HAMZAUNES"],
      ["HAMZAUNES", "EMPIRE"],
    ]);
    expect(realmWordings("CITY OF DWELEDTWO", "Dweledtwo")[1]).toEqual(["DWELEDTWO"]);
  });

  it("has the one wording for a name with no form round it", () => {
    expect(realmWordings("THATSJEMXO", "Thatsjemxo")).toEqual([["THATSJEMXO"]]);
    expect(realmWordings("REALM 4", undefined)).toEqual([["REALM 4"]]);
  });

  it("places the next wording when the full name has no room, and keeps the full name as the text", () => {
    const realm = candidate({
      kind: "realm",
      text: "KINGDOM OF ABCDEFGH",
      size: 12,
      extent: 20,
      wordings: [
        { lines: ["KINGDOM OF ABCDEFGH"], size: 12, extent: 20 },
        { lines: ["ABCDEFGH"], size: 12, extent: 10_000 },
      ],
    });
    const [placed] = placeLabels([realm], 3, 0.1);
    expect(placed!.lines).toEqual(["ABCDEFGH"]);
    expect(placed!.text).toBe("KINGDOM OF ABCDEFGH");
    expect(placed!.options.map((o) => o.lines.join(" "))).toEqual([
      "KINGDOM OF ABCDEFGH",
      "ABCDEFGH",
    ]);
  });

  it("sets two lines as tall as two and as wide as the longer", () => {
    const two = candidate({
      kind: "realm",
      text: "KINGDOM OF ABCDEFGH",
      size: 12,
      wordings: [{ lines: ["KINGDOM OF", "ABCDEFGH"], size: 12 }],
    });
    const one = candidate({ kind: "realm", text: "KINGDOM OF", size: 12 });
    const [a] = placeLabels([two], 3, 0.1);
    const [b] = placeLabels([one], 3, 0.1);
    const height = (p: PlacedLabel): number => p.box[3] - p.box[1];
    expect(height(a!)).toBeGreaterThan(1.8 * height(b!) - 10);
    expect(a!.width).toBeCloseTo(b!.width, 5);
  });

  it("uses the injected measure to size a realm's name, not the model", () => {
    const state = stateOf(present());
    const sizes = (level: number, measure: TextMeasure): number[] =>
      labelCandidates(world, scene, state, level, 1, undefined, measure)
        .filter((c) => c.kind === "realm")
        .map((c) => c.size);
    let smaller = 0;
    for (const level of [0, 1, 2, 3]) {
      const model = sizes(level, modelMeasure);
      const wide = sizes(level, (text, size, style) => 2 * modelMeasure(text, size, style));
      for (let i = 0; i < model.length; i++) {
        expect(wide[i]!).toBeLessThanOrEqual(model[i]!);
        if (wide[i]! < model[i]!) smaller++;
      }
    }
    expect(smaller).toBeGreaterThan(0);
  });
});

describe("the map's edges", () => {
  const base = 0.1;
  const edge: [number, number, number, number] = [0, 0, 1000, 1000];

  it("leaves out the places that stick out of the map when another is inside", () => {
    const realm = candidate({ kind: "realm", text: "ALPHA REALM", x: 100, y: 500, size: 14 });
    const all = labelBoxes(realm, 3, base);
    const inside = labelBoxes(realm, 3, base, modelMeasure, undefined, edge);
    expect(all.some((b) => b[0] < 0)).toBe(true);
    expect(inside.length).toBeGreaterThan(0);
    expect(inside.length).toBeLessThan(all.length);
    for (const b of inside) expect(b[0]).toBeGreaterThanOrEqual(-1);
  });

  it("keeps every place when none is inside", () => {
    const realm = candidate({ kind: "realm", text: "ALPHA REALM", x: 5, y: 500, size: 14 });
    const narrow: [number, number, number, number] = [0, 0, 20, 1000];
    expect(labelBoxes(realm, 3, base, modelMeasure, undefined, narrow)).toEqual(
      labelBoxes(realm, 3, base),
    );
  });

  it("places a name that sits at the edge inside it when the bounds are given", () => {
    const realm = candidate({ kind: "realm", text: "ALPHA REALM", x: 100, y: 500, size: 14 });
    const [placed] = placeLabels([realm], 3, base, modelMeasure, undefined, edge);
    expect(placed!.box[0]).toBeGreaterThanOrEqual(-1);
  });
});

describe("the widest of the rows round a site", () => {
  /** A mesh of cells 10 km wide in rows 10 km apart: row 0 holds 3 cells, row 1 holds 8, row 2 holds 5 in two runs. */
  function rows(): { mesh: FlatMeshData; cells: number[] } {
    const x: number[] = [];
    const y: number[] = [];
    const add = (row: number, xs: number[]): void => {
      for (const px of xs) {
        x.push(px);
        y.push(100 + row * 10);
      }
    };
    add(0, [100, 110, 120]);
    add(1, [60, 70, 80, 90, 100, 110, 120, 130]);
    add(2, [100, 110, 150, 160, 170]);
    return {
      mesh: { x, y, area: x.map(() => 100) } as unknown as FlatMeshData,
      cells: x.map((_, i) => i),
    };
  }

  it("takes the widest unbroken run of the rows within three cells, and says where it is", () => {
    const { mesh, cells } = rows();
    // The site is cell 1 (110, 100) in the row of 3 cells.
    const best = bestChord(mesh, cells, 1);
    expect(best.width).toBeCloseTo(80, 5);
    expect(best.x).toBeCloseTo(95, 5);
    expect(best.y).toBeCloseTo(110, 5);
  });

  it("does not join runs that a gap breaks, and prefers the site's own row on a tie", () => {
    const { mesh } = rows();
    // Only rows 0 and 2: the 2 cells of row 2 near the site beat nothing wider, the gap splits it.
    const only = [0, 1, 2, 11, 12, 13, 14, 15];
    const best = bestChord(mesh, only, 12);
    expect(best.width).toBeCloseTo(30, 5);
    const tie = bestChord(mesh, [0, 1, 2, 11, 12], 1);
    expect(tie.width).toBeCloseTo(30, 5);
    expect(tie.y).toBeCloseTo(100, 5);
  });
});
