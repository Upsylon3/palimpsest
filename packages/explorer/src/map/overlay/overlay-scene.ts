import type { World } from "@palimpsest/core";
import type { Csr } from "../../worker/index-build.js";
import { riverFirstLevels } from "../atlas/level-view.js";
import type { AtlasScene } from "../atlas/scene.js";
import { buildBorderChains, type BorderChain, type BorderSet } from "./borders.js";
import { buildLabelSites, type LabelSites } from "../labels/sites.js";
import { placeSpots } from "./on-the-shore.js";
import { TINTS } from "./palette.js";
import { buildRouteLayer, type RouteLayer } from "./routes.js";
import { giveTints } from "./tints.js";
import { densityEdges, type ViewPalettes } from "./views.js";

export interface OverlayScene {
  /** Every province-province and province-coast boundary, smoothed, ends fixed at the junctions. */
  chains: BorderChain[];
  /** minX, minY, maxX, maxY per chain, km. */
  chainBounds: Float32Array;
  /** Chain ids per province. */
  chainsOfProvince: Csr;
  /**
   * x, y in km per cell: where what it holds is drawn, and what the map goes to. The middle of the
   * cell, or the shore for a settlement by the water.
   */
  spotXY: Float32Array;
  /** The spots of the settlements (indexed by settlement id). */
  settlementXY: Float32Array;
  /**
   * The first tile level at which the atlas draws each river (indexed by river id), so that a
   * label never names a river that is not on the map yet. All zeros when built without the atlas.
   */
  riverLevel: Uint8Array;
  /** Where labels go that do not depend on the year (landmasses, provinces, lakes, seas). */
  labelSites: LabelSites;
  /**
   * Palette index per realm, which its vassals wear too: two that ever touch, or that the legend
   * ever lists together, differ.
   */
  realmTint: Uint8Array;
  /** What it costs that pairs of realms, faiths or peoples share a tint (`colourGroups`), 0 when none does. */
  tintClash: number;
  /** Every trade route's line, cut to where it may be drawn. */
  routes: RouteLayer;
  /** The faith and peoples tints and the density steps of the map views. */
  palettes: ViewPalettes;
}

/**
 * Everything the political layer needs that does not depend on the year, built once per world
 * (in the worker): the border chains, where each settlement stands, a tint per realm, the
 * lines of the trade routes and the map views' palettes. With the atlas scene it also knows the
 * drawn shores, for the harbours and the borders along a coast, and the level each river first
 * appears at, for the labels.
 */
export function buildOverlayScene(
  world: World,
  atlas?: Pick<AtlasScene, "rivers" | "coastlines" | "lakeShores">,
  borders?: BorderSet,
): OverlayScene {
  const mesh = world.geography.mesh;
  const shores = atlas === undefined ? [] : [...atlas.coastlines, ...atlas.lakeShores];
  const set = borders ?? buildBorderChains(world, shores);
  const h = world.society.history;
  const spotXY = placeSpots(world, shores);
  const settlementXY = Float32Array.from(
    h.settlements.flatMap(({ cell }) => [spotXY[2 * cell]!, spotXY[2 * cell + 1]!]),
  );
  const [realms, faiths, peoples] = giveTints(world, TINTS.length);
  return {
    chains: set.chains,
    chainBounds: set.bounds,
    chainsOfProvince: set.chainsOfProvince,
    spotXY,
    settlementXY,
    riverLevel:
      atlas === undefined
        ? new Uint8Array(world.geography.hydrology.rivers.length)
        : riverFirstLevels(atlas.rivers, { width: mesh.width, height: mesh.height }),
    labelSites: buildLabelSites(world),
    realmTint: realms!.tint,
    tintClash: realms!.clash + faiths!.clash + peoples!.clash,
    routes: buildRouteLayer(world, spotXY),
    palettes: {
      faith: faiths!.tint,
      people: peoples!.tint,
      densitySteps: densityEdges(world),
    },
  };
}
