import { stateAt, type FlatWorld, type YearState } from "@palimpsest/core";
import { beforeAll, expect, it } from "vitest";
import { buildAtlasScene } from "../../src/map/atlas/scene.js";
import { buildOverlayScene, type OverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { canalsIn } from "../../src/map/overlay/render-overlay.js";
import { signsOf } from "../../src/map/overlay/signs.js";
import { MAP_VIEWS, viewColouring, type MapViewKind } from "../../src/map/overlay/views.js";
import type { MapStyle } from "../../src/map/style.js";
import { baseScale } from "../../src/map/tiles.js";
import { landmarkNear } from "../../src/ui/map-info.js";
import { worldWith } from "../world-with.js";

let world: FlatWorld;
let scene: OverlayScene;
let present: YearState;

beforeAll(() => {
  world = worldWith(
    "standard",
    (s, w) =>
      s.realmOverlord.some((lord) => lord >= 0) &&
      w.society.history.landmarks.some((l) => l.kind === "canal" && l.built >= 0) &&
      w.society.history.settlements.filter((x) => x.abandoned >= 0).length > 12,
  );
  scene = buildOverlayScene(world, buildAtlasScene(world));
  present = stateAt(world.society.history, world.society.history.years);
}, 120_000);

const key = (view: MapViewKind, level: number, style: MapStyle = "painted") =>
  signsOf(world, scene, present, viewColouring(view, world, scene, present), style, level, 1);

it("a canal is a sign of the map from the zoom that shows the waters it joins, as long as it holds", () => {
  const { landmarks, years } = world.society.history;
  const canals = landmarks.filter((l) => l.kind === "canal");
  expect([...scene.routes.canals.keys()]).toEqual(canals.map((l) => l.id));
  for (const { id, built, ruined } of canals) {
    const { line, level } = scene.routes.canals.get(id)!;
    const shown = (year: number, view: MapViewKind, at: number): boolean =>
      canalsIn(scene, stateAt(world.society.history, year), view, at).some((c) => c.line === line);
    if (built < 0) continue;
    const near = Math.max(5, level);
    expect([shown(built, "political", near), shown(built, "land", near)]).toEqual([true, false]);
    expect(shown(built, "political", level - 1)).toBe(false);
    expect(shown(built - 1, "political", near)).toBe(false);
    // The pointer finds it along its line.
    const at = baseScale(world.geography.mesh) * 2 ** near;
    const then = stateAt(world.society.history, built);
    const found = (view: MapViewKind): boolean =>
      line.roads.some((piece) =>
        piece.some(
          (x, i) =>
            i % 2 === 0 &&
            landmarkNear(world, scene, then, near, at, x, piece[i + 1]!, 1, view) === id,
        ),
      );
    expect([found("political"), found("land")]).toEqual([true, false]);
    if (ruined >= 0) expect(shown(Math.min(ruined, years), "political", near)).toBe(false);
  }
});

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
  for (const id of ["realm-border", "province-border", "vassal", "canal", "road", "sea-route"])
    expect(land).not.toContain(id);
  expect(land).toEqual(expect.arrayContaining(["village", "river", "mountain", "broadleaf"]));
  expect(ids("faith", 4)).not.toContain("mountain");
  expect(ids("faith", 4, "classic")).toContain("mountain");
});
