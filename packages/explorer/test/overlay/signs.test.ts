import { stateAt, type World, type YearState } from "@palimpsest/core";
import { beforeAll, expect, it } from "vitest";
import { buildAtlasScene } from "../../src/map/atlas/scene.js";
import { buildOverlayScene, type OverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { signsOf } from "../../src/map/overlay/signs.js";
import { MAP_VIEWS, viewColouring, type MapViewKind } from "../../src/map/overlay/views.js";
import type { MapStyle } from "../../src/map/style.js";
import { worldWith } from "../world-with.js";

let world: World;
let scene: OverlayScene;
let present: YearState;

beforeAll(() => {
  world = worldWith(
    "standard",
    (s, w) =>
      s.realmOverlord.some((lord) => lord >= 0) &&
      w.society.history.settlements.filter((x) => x.abandoned >= 0).length > 12,
  );
  scene = buildOverlayScene(world, buildAtlasScene(world));
  present = stateAt(world.society.history, world.society.history.years);
}, 120_000);

const key = (view: MapViewKind, level: number, style: MapStyle = "painted") =>
  signsOf(world, scene, present, viewColouring(view, world, scene, present), style, level, 1);

it("the key lists the signs that the map draws at its zoom, each once and somewhere", () => {
  for (const { kind } of MAP_VIEWS) {
    for (let level = 0; level <= 5; level++) {
      const signs = key(kind, level, "classic");
      for (const of of ["id", "text"] as const)
        expect(new Set(signs.map((s) => s[of])).size).toBe(signs.length);
      for (const { id, places } of signs) {
        if (places === null) continue;
        const { marks, lines, land } = places();
        expect(marks.length + lines.length + land.length, `${id} in ${kind}`).toBeGreaterThan(0);
      }
    }
  }
  const ids = (view: MapViewKind, level: number, style?: MapStyle): string[] =>
    key(view, level, style).map((s) => s.id);
  expect(ids("political", 0)).toEqual(expect.arrayContaining(["capital", "city", "realm-border"]));
  const closeIn = ["temple", "province-border"];
  for (const id of [...closeIn, "ruin"]) expect(ids("political", 0)).not.toContain(id);
  // From afar a village shows only where a realm has its seat.
  const villages = (level: number): number =>
    key("political", level)
      .find((s) => s.id === "village")
      ?.places?.().marks.length ?? 0;
  expect(villages(0)).toBeLessThan(villages(4) / 4);
  // A ruin gives way to every place that stands: only the closest zoom has room for one.
  expect(ids("political", 5)).toContain("ruin");
  expect(ids("political", 4)).toEqual(expect.arrayContaining([...closeIn, "vassal", "road"]));
  // The land view has no borders and no routes, and shows the signs of the ground when painted too.
  const land = ids("land", 4);
  for (const id of ["realm-border", "province-border", "vassal", "road", "sea-route"])
    expect(land).not.toContain(id);
  expect(land).toEqual(expect.arrayContaining(["village", "river", "mountain", "broadleaf"]));
  expect(ids("faith", 4)).not.toContain("mountain");
  expect(ids("faith", 4, "classic")).toContain("mountain");
});
