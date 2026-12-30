import { generateWorld, meshFromData, stateAt, type Place } from "@palimpsest/core";
import { expect, it } from "vitest";
import { paintFaces } from "../../src/globe/faces.js";
import { northOf, rightOf } from "../../src/globe/globe-camera.js";
import { createGlobeNames, type GlobeName } from "../../src/globe/globe-names.js";
import { modelMeasure } from "../../src/map/labels/measure.js";
import { ownerOf } from "../../src/state/year-state.js";

const planet = generateWorld({ seed: "p7", size: "tiny-planet", historyYears: 1500 });
const faces = paintFaces(planet, 256);
const mesh = meshFromData(planet.geography.mesh);
if (mesh.kind !== "round") throw new Error("not a planet");

/** The realms that hold the cell at a place of the unit sphere, which can be a small lake, or one beside it. */
function holders(state: Parameters<typeof ownerOf>[0], { x, y, z }: Place): Set<number> {
  const { radius } = faces;
  if (mesh.kind !== "round") return new Set();
  const cell = mesh.cellAt({ x: x * radius, y: y * radius, z: z * radius });
  const around = mesh.neighborList.subarray(mesh.neighborStart[cell], mesh.neighborStart[cell + 1]);
  const provinces = [cell, ...around].map((c) => planet.provinces.provinceOf[c]!);
  return new Set(provinces.filter((p) => p >= 0).map((p) => ownerOf(state, p)));
}

/** Whether the writing of one name runs through that of another, `kmPerPx` away. */
function isCrossed(a: GlobeName, b: GlobeName, kmPerPx: number): boolean {
  const px = faces.radius / kmPerPx;
  const along = (v: Place, p: Place): number => (v.x * p.x + v.y * p.y + v.z * p.z) * px;
  const north = northOf(a.at);
  const east = rightOf({ at: a.at, up: north });
  if (along(a.at, b.at) <= 0) return false;
  return (
    Math.abs(along(east, b.at)) < (a.width + b.width) / 2 &&
    Math.abs(along(north, b.at)) < (a.size * a.lines.length + b.size * b.lines.length) / 2
  );
}

it("sets each realm's name on its own land and clear of the others, in any year and from any height", () => {
  const namesIn = createGlobeNames(planet, faces, modelMeasure);
  for (const year of [500, 1500]) {
    const state = stateAt(planet.society.history, year);
    for (const kmPerPx of [1.6, 0.5]) {
      const names = namesIn(state, kmPerPx, "political");
      const realms = names.filter(({ ref }) => ref.kind === "realm");
      expect(realms.length).toBeGreaterThan(3);
      for (const { ref, at } of realms) expect(holders(state, at)).toContain(ref.id);
      for (const a of names)
        for (const b of names) expect(a !== b && isCrossed(a, b, kmPerPx)).toBe(false);
    }
  }
});
