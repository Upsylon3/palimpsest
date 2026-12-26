import { generateWorld } from "@palimpsest/core";
import { describe, expect, it, vi } from "vitest";
import { buildLevelViews } from "../../src/map/atlas/level-view.js";
import { buildAtlasScene } from "../../src/map/atlas/scene.js";

const world = { width: 1600, height: 1000 };

describe("outlines", () => {
  it("every coast and lake outline of the tiny seeds closes, and survives every level", () => {
    for (const seed of ["palimpsest", "outline-1", "outline-2"]) {
      const scene = buildAtlasScene(generateWorld({ seed, size: "tiny" }));
      expect(scene.waters.coastlines.length).toBeGreaterThan(0);
      for (const l of [...scene.waters.coastlines, ...scene.waters.lakeShores])
        expect(l.closed).toBe(true);
      for (const view of scene.levels) {
        expect(view.coasts).toHaveLength(scene.waters.coastlines.length);
        expect(view.lakes).toHaveLength(scene.waters.lakeShores.length);
      }
    }
  }, 120_000);

  it("warns about an outline that is not closed instead of dropping it silently", () => {
    const warn = vi.fn();
    const square = new Float64Array([0, 0, 100, 0, 100, 100, 0, 100]);
    const views = buildLevelViews(
      {
        coastlines: [{ points: square, closed: true }],
        lakeShores: [{ points: square, closed: false }],
        rivers: [],
      },
      world,
      new Uint8Array(0),
      warn,
    );
    expect(views[0]!.coasts).toHaveLength(1);
    expect(views[0]!.lakes).toHaveLength(0);
    expect(warn).toHaveBeenCalled();
    expect(warn.mock.calls[0]![0]).toMatch(/lake outline 0 is not closed/);
  });
});
