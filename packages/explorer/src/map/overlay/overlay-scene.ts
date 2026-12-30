import { placeSpots, stateAt, type FlatWorld, type World } from "@palimpsest/core";
import type { Ways } from "../../globe/lines.js";
import type { Csr } from "../../worker/index-build.js";
import { riverFirstLevels } from "../atlas/level-view.js";
import { GLYPH_KINDS, type AtlasScene, type GlyphKind } from "../atlas/scene.js";
import type { Bounds } from "../camera.js";
import {
  buildBorderChains,
  buildClimateChains,
  type BorderChain,
  type BorderSet,
  type Chains,
} from "./borders.js";
import { buildLabelSites, holdersIn, type LabelSites } from "../labels/sites.js";
import { TINTS } from "./palette.js";
import { buildRouteLayer, type RouteLayer } from "./routes.js";
import { giveTints, type Tints } from "./tints.js";
import { densityEdges, type ViewPalettes } from "./views.js";

export interface OverlayScene {
  /** Every province-province and province-coast boundary, smoothed, ends fixed at the junctions. */
  chains: BorderChain[];
  /** minX, minY, maxX, maxY per chain, km. */
  chainBounds: Float32Array;
  /** Chain ids per province. */
  chainsOfProvince: Csr;
  /** The boundaries between the climates, for the land view: a chain's sides are biomes. */
  climates: Chains;
  /**
   * x, y in km per cell: where what it holds is drawn, and what the map goes to. The middle of the
   * cell, or the shore or the river's bank for a settlement by the water.
   */
  spotXY: Float32Array;
  /** The spots of the settlements (indexed by settlement id). */
  settlementXY: Float32Array;
  /**
   * The first tile level at which the atlas draws each river (indexed by river id), so that a
   * label never names a river that is not on the map yet. All zeros when built without the atlas.
   */
  riverLevel: Uint8Array;
  /**
   * The first tile level at which the atlas draws each of its signs of the ground, for the key to
   * the signs. Empty when built without the atlas.
   */
  groundLevel: Partial<Record<GlyphKind, number>>;
  /** Where labels go that do not depend on the year (landmasses, provinces, lakes, seas). */
  labelSites: LabelSites;
  /**
   * Palette index per realm, which its vassals wear too: two that ever touch, or that the legend
   * ever lists together, differ.
   */
  realmTint: Uint8Array;
  /** Every trade route's line, its stretches by road and by ship. */
  routes: RouteLayer;
  /** The faith and peoples tints and the density steps of the map views. */
  palettes: ViewPalettes;
}

/** The box round all the land. */
export function landBounds({ chainBounds: b }: Pick<OverlayScene, "chainBounds">): Bounds {
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < b.length; i += 4) {
    box[0] = Math.min(box[0], b[i]!);
    box[1] = Math.min(box[1], b[i + 1]!);
    box[2] = Math.max(box[2], b[i + 2]!);
    box[3] = Math.max(box[3], b[i + 3]!);
  }
  return box;
}

/** The box round some provinces, km; null when they are not on the map. */
export function boundsOfProvinces(
  {
    chainsOfProvince: { start, items },
    chainBounds: b,
  }: Pick<OverlayScene, "chainBounds" | "chainsOfProvince">,
  provinces: readonly number[],
): Bounds | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of provinces) {
    for (let i = start[p]!; i < start[p + 1]!; i++) {
      const c = 4 * items[i]!;
      x0 = Math.min(x0, b[c]!);
      y0 = Math.min(y0, b[c + 1]!);
      x1 = Math.max(x1, b[c + 2]!);
      y1 = Math.max(y1, b[c + 3]!);
    }
  }
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}

/** What the views take their colours from. The globe of a planet and all its sheets have the same. */
export type Hues = Pick<OverlayScene, "realmTint" | "palettes">;

/** What the map of a sheet needs of the history of its planet. */
export interface FromPlanet {
  /** Its ways of trade, as they run on the sheet. */
  ways: Ways;
  /** The realm that holds each province when the sheet opens, -1 for none. */
  holder: Int32Array;
}

/** All the rest: where things lie and how the lines run. */
export type OverlayLines = Omit<OverlayScene, keyof Hues>;

export const huesOf = (world: World, { realms, faiths, peoples }: Tints): Hues => ({
  realmTint: realms,
  palettes: { faith: faiths, people: peoples, densitySteps: densityEdges(world) },
});

/** The scene of a world, once per world (in the worker). */
export const buildOverlayScene = (
  world: FlatWorld,
  atlas?: Pick<AtlasScene, "waters" | "glyphs">,
  borders?: BorderSet,
): OverlayScene => ({
  ...buildOverlayLines(world, atlas, borders),
  ...huesOf(world, giveTints(world, TINTS.length)),
});

/**
 * All of it but for the colours: the border chains, where each settlement stands and the lines of
 * the trade routes. With the atlas scene it also knows the drawn shores, for the harbours and the
 * borders along a coast, and the level at which each river and each kind of ground first appears,
 * for the labels and the key. A sheet has some of it, like its colours, from its planet.
 */
export function buildOverlayLines(
  world: FlatWorld,
  atlas?: Pick<AtlasScene, "waters" | "glyphs">,
  borders?: BorderSet,
  planet?: FromPlanet,
): OverlayLines {
  const mesh = world.geography.mesh;
  const { coastlines = [], lakeShores = [] } = atlas?.waters ?? {};
  const shores = [...coastlines, ...lakeShores];
  const set = borders ?? buildBorderChains(world, shores);
  const h = world.society.history;
  const spotXY = placeSpots(world, atlas?.waters ?? null);
  const settlementXY = Float32Array.from(
    h.settlements.flatMap(({ cell }) => [spotXY[2 * cell]!, spotXY[2 * cell + 1]!]),
  );
  const groundLevel: OverlayScene["groundLevel"] = {};
  atlas?.glyphs.level.forEach((level, i) => {
    const kind = GLYPH_KINDS[atlas.glyphs.kind[i]!]!;
    groundLevel[kind] = Math.min(level, groundLevel[kind] ?? level);
  });
  const riverLevel =
    atlas === undefined
      ? new Uint8Array(world.geography.hydrology.rivers.length)
      : riverFirstLevels(atlas.waters.rivers, { width: mesh.width, height: mesh.height });
  return {
    chains: set.chains,
    chainBounds: set.bounds,
    chainsOfProvince: set.chainsOfProvince,
    climates: buildClimateChains(world, shores),
    spotXY,
    settlementXY,
    riverLevel,
    groundLevel,
    labelSites: buildLabelSites(world, planet?.holder ?? holdersIn(stateAt(h, h.years))),
    routes: buildRouteLayer(world, spotXY, riverLevel, planet?.ways),
  };
}
