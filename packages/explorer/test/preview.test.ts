import { generateWorld, meshFromData } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { PREVIEW_WIDTH, buildPreviewLookup, samplePreview } from "../src/worker/preview.js";

const world = generateWorld({ seed: "preview", size: "tiny" });
const mesh = world.geography.mesh;

describe("preview sampler", () => {
  it("rasterises at the map's aspect ratio, about 480 px wide", () => {
    const lookup = buildPreviewLookup(mesh);
    expect(lookup.width).toBe(PREVIEW_WIDTH);
    expect(lookup.height).toBe(Math.round((PREVIEW_WIDTH * mesh.height) / mesh.width));
    expect(lookup.cells).toHaveLength(lookup.width * lookup.height);
  });

  it("gives each pixel the elevation of the cell at its centre, in a fresh array each time", () => {
    const lookup = buildPreviewLookup(mesh);
    const m = meshFromData(mesh);
    const elevation = world.geography.elevation;
    const a = samplePreview(lookup, elevation);
    const b = samplePreview(lookup, elevation);
    expect(a.width).toBe(lookup.width);
    expect(a.height).toBe(lookup.height);
    expect(a.elevation).not.toBe(b.elevation);
    expect(a.elevation.buffer).not.toBe(elevation.buffer);
    for (const [px, py] of [
      [0, 0],
      [100, 50],
      [lookup.width - 1, lookup.height - 1],
      [240, 150],
    ] as const) {
      const x = ((px + 0.5) / lookup.width) * mesh.width;
      const y = ((py + 0.5) / lookup.height) * mesh.height;
      expect(a.elevation[py * lookup.width + px]).toBe(elevation[m.cellAt(x, y)]);
    }
  });
});
