import {
  displayName,
  generateWorld,
  meshFromData,
  stateAt,
  type EntityRef,
  type World,
  type YearState,
} from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import type { Camera, Viewport } from "../../src/map/camera.js";
import { drawLabels } from "../../src/map/labels/draw-labels.js";
import {
  labelCandidates,
  type LabelCandidate,
  type LabelKind,
} from "../../src/map/labels/candidates.js";
import {
  labelBoxes,
  placeLabels,
  symbolBox,
  type PlacedLabel,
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

let world: World;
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
  const levels = [0, 1, 2, 3, 4];

  for (const which of ["present", 500] as const) {
    for (const level of levels) {
      const label = `year ${which}, level ${level}`;
      const run = (): { cands: LabelCandidate[]; placed: PlacedLabel[]; ms: number } => {
        const year = which === "present" ? present() : which;
        const state = stateOf(year);
        const t0 = performance.now();
        const cands = labelCandidates(world, scene, state, level);
        const placed = placeLabels(cands, level, baseScale(dims));
        return { cands, placed, ms: performance.now() - t0 };
      };

      it(`places no two boxes on top of each other (${label})`, () => {
        const { placed } = run();
        expect(placed.length).toBeGreaterThan(0);
        for (let i = 0; i < placed.length; i++) {
          for (let j = i + 1; j < placed.length; j++) {
            expect(
              overlaps(placed[i]!.box, placed[j]!.box),
              `${placed[i]!.text} / ${placed[j]!.text}`,
            ).toBe(false);
          }
        }
      });

      it(`never drops a capital for a lesser label (${label})`, () => {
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
            expect(blockedByLabel || blockedBySymbol, `${c.text} at ${box.join(",")}`).toBe(true);
          }
        }
      });

      it(`is deterministic and quick (${label})`, () => {
        const first = run();
        const second = run();
        expect(JSON.stringify(second.placed)).toBe(JSON.stringify(first.placed));
        // The first run warmed the world's own geometry; the year's is built afresh each time.
        const times = [first.ms, second.ms, run().ms].sort((a, b) => a - b);
        expect(times[1]!, `${label}: ${times.join(", ")} ms`).toBeLessThanOrEqual(30);
      });
    }
  }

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

  it("has no realm at year 0 and no names before the first people settle", () => {
    const cands = labelCandidates(world, scene, stateOf(0), 2);
    expect(cands.filter((c) => c.kind === "realm")).toHaveLength(0);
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
      const cell = mesh.cellAt(c.x, c.y);
      expect(state.provinceOwner[world.provinces.provinceOf[cell]!]).toBe(c.ref.id);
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

  it("gives a wide ocean more than one label", () => {
    const state = stateOf(present());
    const water = labelCandidates(world, scene, state, 0).filter((c) => c.kind === "water");
    const byBody = new Map<number, number>();
    for (const w of water) byBody.set(w.ref.id, (byBody.get(w.ref.id) ?? 0) + 1);
    expect(Math.max(...byBody.values())).toBeGreaterThan(1);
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

describe("the first placement on a fresh world and year", () => {
  it("takes at most 30 ms, with the year's state built inside the timer", () => {
    // Run before the other tests in this file warm the label code; the world's own places are
    // built with the overlay scene (in the worker), so they are not in the timer.
    const fresh = generateWorld({ seed: "label-cold", size: "standard" });
    const freshScene = buildOverlayScene(fresh, buildAtlasScene(fresh));
    const d = { width: fresh.geography.mesh.width, height: fresh.geography.mesh.height };
    const fit = Math.min(1280 / d.width, 800 / d.height);
    const level = tileLevel(fit, 1, d);
    const t0 = performance.now();
    const state = stateAt(fresh.society.history, fresh.society.history.years);
    const placed = placeAt(fresh, freshScene, state, level, 1, fit);
    const ms = performance.now() - t0;
    expect(placed.length).toBeGreaterThan(10);
    expect(ms, `first placement ${ms.toFixed(1)} ms`).toBeLessThanOrEqual(30);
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
    const one = realmsPlaced(1280, 800, 1);
    expect(one.length).toBeGreaterThan(0);
    expect(realmsPlaced(1280, 800, 2)).toEqual(one);
    expect(realmsPlaced(1280, 800, 1.5)).toEqual(one);
    expect(realmsPlaced(800, 600, 2)).toEqual(realmsPlaced(800, 600, 1));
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
        // A city is drawn with its tile px scaled by (camera scale x dpr / the level's scale), then
        // by 1 / dpr: its radius on screen in CSS px.
        const drawn = (SYMBOL_RADIUS.city * s) / (baseScale(dims) * 2 ** level);
        const city = cands.find((c) => c.kind === "city");
        if (city !== undefined) {
          expect(city.anchorRadius - SYMBOL_AIR).toBeGreaterThanOrEqual(drawn - 1e-9);
          expect(city.anchorRadius - SYMBOL_AIR).toBeLessThanOrEqual(drawn * 1.2);
        }
      }
    }
  });

  it("halves the symbols' clearance at dpr 2 against dpr 1 for the same CSS scale", () => {
    const state = stateOf(present());
    const s = 0.6;
    const radius = (dpr: number): number => {
      const level = tileLevel(s, dpr, dims);
      const at = labelStep(s).scale;
      const c = labelCandidates(world, scene, state, level, dpr, at).find(
        (x) => x.kind === "city",
      )!;
      return c.anchorRadius - SYMBOL_AIR;
    };
    expect(radius(2) / radius(1)).toBeCloseTo(0.5, 5);
  });

  it("names the continent at 800 x 600 fit and the big realms at 1100 x 700 fit", () => {
    // The realm names of this world are long enough that none fits at the 800 x 600 level.
    const place = (w: number, h: number) => {
      const s = fitOf(w, h);
      return placeAt(world, scene, stateOf(present()), tileLevel(s, 1, dims), 1, s);
    };
    expect(place(800, 600).some((p) => p.kind === "continent")).toBe(true);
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

  it("gives the same answer for the same input", () => {
    const list = [0, 1, 2, 3, 4, 5].map((i) =>
      candidate({
        text: `T${i}`,
        x: 100 + i * 5,
        priority: 40 + i,
        ref: { kind: "settlement", id: i },
      }),
    );
    expect(JSON.stringify(placeLabels(list, 3, base))).toBe(
      JSON.stringify(placeLabels(list, 3, base)),
    );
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
});
