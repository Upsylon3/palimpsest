import { generateWorld, type EntityRef, type Place } from "@palimpsest/core";
import { expect, it } from "vitest";
import { paintFaces } from "../../src/globe/faces.js";
import { dragGlobe, globeOver, screenOf } from "../../src/globe/globe-camera.js";
import { namesOnGlobe } from "../../src/globe/draw-lights.js";
import { lightOnGlobe, markedLands } from "../../src/globe/lights.js";
import { gazeOf } from "../../src/globe/look.js";
import { createYearStates } from "../../src/state/year-state.js";

const planet = generateWorld({ seed: "p7", size: "tiny-planet", historyYears: 1500 });
const faces = paintFaces(planet, 256);
const states = createYearStates(planet);
const { history } = planet.society;
const lightOf = (ref: EntityRef, year = 1500) => lightOnGlobe(planet, faces, states, ref, year);

it("points over the horizon to a town, the way the globe is to be turned", () => {
  const VP = { widthCss: 800, heightCss: 600, dpr: 1 };
  const NOTHING_OVER = { left: 0, top: 0, right: 0, bottom: 0 };
  const KM = 3;
  const { radius } = faces;
  const towns = history.settlements.filter((s) => s.abandoned < 0).slice(0, 6);
  expect(towns).toHaveLength(6);
  for (const { id } of towns) {
    const light = lightOf({ kind: "settlement", id });
    const town = light.rings[0]!.at;
    const things = [{ light, strength: "hover" as const, isOnSheet: false }];
    const behind: Place = { x: -town.y, y: town.x, z: -town.z };
    const far = Math.hypot(behind.x, behind.y, behind.z);
    let camera = globeOver({ x: behind.x / far, y: behind.y / far, z: behind.z / far }, KM);
    const named = () =>
      namesOnGlobe(things, [], gazeOf(camera, VP, radius, null), VP, NOTHING_OVER);
    expect(named()[0]!.arrow, `town ${id}`).not.toBeNull();
    for (let k = 0; k < 40 && named()[0]!.arrow !== null; k++) {
      const { x, y, dx, dy } = named()[0]!.arrow!;
      expect(Math.hypot(x - 400, y - 300)).toBeLessThanOrEqual(radius / KM);
      const middle = { x: 400, y: 300 };
      camera = dragGlobe(camera, VP, radius, middle, { x: 400 - 25 * dx, y: 300 - 25 * dy });
    }
    const [name] = named();
    expect(name!.arrow, `town ${id}`).toBeNull();
    const at = screenOf(camera, VP, radius, town)!;
    expect([name!.x, name!.y]).toEqual([expect.closeTo(at.x, 3), expect.closeTo(at.y, 3)]);
  }
});

it("marks the lands of both sides of a war, each in its own ink", () => {
  const war = history.wars.find((w) => w.attackerAllies.length > 0)!;
  const { provinceOwner } = states(war.started);
  const light = lightOf({ kind: "war", id: war.id }, war.started);
  const { of, outlines } = markedLands(planet, [{ light, strength: "hover", isOnSheet: false }])!;
  const sideOf = (p: number): number =>
    [war.attacker, ...war.attackerAllies].includes(provinceOwner[p]!)
      ? 1
      : [war.defender, ...war.defenderAllies].includes(provinceOwner[p]!)
        ? 2
        : 0;
  expect([...of]).toEqual(planet.provinces.provinces.map((_, p) => sideOf(p)));
  expect(new Set(of).size).toBe(3);
  expect(outlines[0]!.rgb).not.toEqual(outlines[1]!.rgb);
});
