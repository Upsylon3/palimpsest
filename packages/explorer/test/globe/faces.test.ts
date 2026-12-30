import { generateWorld, meshFromData, placeOf } from "@palimpsest/core";
import { expect, it } from "vitest";
import { dotAt, paintFaces, shoreDots } from "../../src/globe/faces.js";

it("leaves out from afar the lakes that are too small for their shores", () => {
  const world = generateWorld({ seed: "p20", size: "tiny-planet" });
  const { geography } = world;
  const { waterBodyOf } = geography;
  const isSmall = ({ kind, id }: { kind: string; id: number }): boolean =>
    kind === "lake" && id % 2 === 0;
  const waterBodies = geography.waterBodies.map((body) =>
    isSmall(body) ? { ...body, areaKm2: 100 } : body,
  );
  const mesh = meshFromData(geography.mesh);
  if (mesh.kind !== "round") throw new Error("not a planet");
  const { radius } = mesh;
  const { levels } = paintFaces({ ...world, geography: { ...geography, waterBodies } }, 512);
  const [near, ...far] = levels.map((level) => {
    const shown = new Set<number>();
    waterBodyOf.forEach((body, cell) => {
      const { x, y, z } = placeOf(mesh, cell);
      const dot = dotAt(level, { x: x / radius, y: y / radius, z: z / radius });
      if (body >= 0 && shoreDots(level.shore[dot]!) < 0) shown.add(body);
    });
    return shown;
  });
  const left = waterBodies.filter((body) => isSmall(body) && near!.delete(body.id));
  expect(left.length).toBeGreaterThan(1);
  expect(far.length).toBeGreaterThan(1);
  for (const shown of far) expect(shown).toEqual(near);
});
