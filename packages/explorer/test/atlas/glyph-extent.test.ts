import { describe, expect, it } from "vitest";
import { drawGlyphs } from "../../src/map/atlas/draw-glyphs.js";
import { MAX_GLYPH_EXTENT_PX, glyphExtent } from "../../src/map/atlas/glyphs.js";
import type { Glyph, GlyphKind } from "../../src/map/atlas/scene.js";

interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** A canvas stub that records the ink a draw leaves: path points widened by half the line width. */
function recorder(): { ctx: CanvasRenderingContext2D; box: Box } {
  const box: Box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  let path: Array<[number, number]> = [];
  const state: Record<string, unknown> = { lineWidth: 1 };
  const add = (x: number, y: number): void => {
    path.push([x, y]);
  };
  const ink = (grow: number): void => {
    for (const [x, y] of path) {
      box.minX = Math.min(box.minX, x - grow);
      box.maxX = Math.max(box.maxX, x + grow);
      box.minY = Math.min(box.minY, y - grow);
      box.maxY = Math.max(box.maxY, y + grow);
    }
  };
  const methods = {
    save: () => {},
    restore: () => {},
    beginPath: () => {
      path = [];
    },
    closePath: () => {},
    moveTo: add,
    lineTo: add,
    // A curve never leaves the triangle of where it starts, bends and ends.
    quadraticCurveTo: (bendX: number, bendY: number, x: number, y: number) => {
      add(bendX, bendY);
      add(x, y);
    },
    arc: (x: number, y: number, r: number, a0: number, a1: number) => {
      const full = a1 - a0 >= 2 * Math.PI;
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const a = full ? (2 * Math.PI * i) / steps : a0 + ((a1 - a0) * i) / steps;
        add(x + r * Math.cos(a), y + r * Math.sin(a));
      }
    },
    fill: () => ink(0),
    stroke: () => ink((state["lineWidth"] as number) / 2),
  };
  const ctx = new Proxy(state, {
    get: (t, k: string) => (k in methods ? methods[k as keyof typeof methods] : t[k]),
    set: (t, k: string, v: unknown) => {
      t[k] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, box };
}

const KINDS: GlyphKind[] = [
  ...(["mountain", "hill", "broadleaf", "palm", "conifer", "grass"] as const),
  ...(["marsh", "dunes", "ice"] as const),
];

describe("glyph extents", () => {
  for (const kind of KINDS) {
    it(`${kind}: the declared extent covers everything drawn, over 4096 ranks`, () => {
      const sizes = kind === "mountain" ? [0, 0.25, 0.5, 1] : [0.5];
      let widest = 0;
      for (const size of sizes) {
        // Ranks across 0..1 sample the variants (side, shift, arc count); the extremes between
        // samples are covered by the extent's analytic margins.
        for (let i = 0; i < 4096; i++) {
          const g: Glyph = { kind, x: 0, y: 0, size, rank: i / 4096, level: 0 };
          const { ctx, box } = recorder();
          drawGlyphs(ctx, [g], (x, y) => [x, y]);
          const e = glyphExtent(g);
          const label = `${kind} size ${size} rank ${g.rank}`;
          expect(-box.minX, label + " left").toBeLessThanOrEqual(e.left + 1e-9);
          expect(box.maxX, label + " right").toBeLessThanOrEqual(e.right + 1e-9);
          expect(-box.minY, label + " up").toBeLessThanOrEqual(e.up + 1e-9);
          expect(box.maxY, label + " down").toBeLessThanOrEqual(e.down + 1e-9);
          widest = Math.max(widest, e.left, e.right, e.up, e.down);
        }
      }
      expect(widest).toBeLessThanOrEqual(MAX_GLYPH_EXTENT_PX);
    });
  }
});
