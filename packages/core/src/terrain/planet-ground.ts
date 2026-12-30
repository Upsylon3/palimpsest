/**
 * The ground of a planet, laid in two passes. Cells of 60 km settle where plates, lands and chains
 * of islands lie. Then the same ground is laid again with cells fit for what is there: narrow on
 * land, wider on the sea.
 */
import { createMapNoise } from "../geometry/map-noise";
import type { RoundMesh } from "../geometry/mesh";
import { kmToNearest } from "../geometry/nearest";
import { kmBetween, placeOf, type Place } from "../geometry/place";
import { createGradedMesh, createRoundMesh } from "../geometry/round-mesh";
import type { StreamFactory } from "../rng/streams";
import { ROUND_TABLE, isRound, type ResolvedSettings } from "../world/settings";
import { computeElevation } from "./elevation";
import { assignPlates, joinPieces, warpedPlace, type PlateMap } from "./plates";
import { ISLE_REACH, planChains, raiseIsles, type Isle } from "./shelves";

/** Width of a cell in the first pass, km. */
export const FIRST_KM = 60;
/** Ground higher than this in the first pass may hold land in the second, m. */
const MAY_BE_LAND = -20;
/**
 * Land cells reach this far from the middle of a cell that may hold land, in cells of the first
 * pass: over its neighbours too, for on narrow cells the coast has more bends.
 */
const LAND_REACH = 1.25;
/** From there on the cells of coastal seas reach this many of their own widths. */
const COAST_REACH = 6;
/** The borders of plates are bent by up to this many cells of the first pass, in waves so wide, km. */
const BEND = 0.9;
const BEND_KM = 150;
/** A cell this many times as large as one on land is one of the sea, and holds no land. */
const TOO_WIDE = 4;
/** What the second pass finds above the sea there lies this deep, m. */
const DROWNED = -10;

export interface PlanetGround {
  mesh: RoundMesh;
  plates: PlateMap;
  /** m, before erosion. */
  heights: Float32Array;
  /** The cells over hot spots: a volcano stands on each. */
  hotSpots: number[];
}

export function layPlanet(
  s: ResolvedSettings,
  streams: StreamFactory,
  onFirst: (mesh: RoundMesh, heights: Float32Array) => void = () => {},
): PlanetGround {
  if (!isRound(s.size)) throw new RangeError(`${s.size} is not the size of a planet`);
  const { radius, cells } = ROUND_TABLE[s.size];
  const rough = createRoundMesh({ radius, spacing: FIRST_KM }, streams("mesh"));
  const roughPlates = assignPlates(rough, s, streams("plates"));
  const lands = computeElevation(
    rough,
    roughPlates,
    { ...s, spacing: FIRST_KM },
    streams("elevation"),
  );
  const toLand = kmToNearest(rough, (c) => lands[c]! >= 0);
  const chains = planChains(rough, roughPlates, toLand, streams("chains"));
  onFirst(rough, lands);

  const levelOf = levelsAround(rough, lands, chains.flat(), cells[1]);
  const mesh = createGradedMesh(radius, cells, levelOf, streams("mesh.fine"));
  const plates = finerPlates(rough, roughPlates, mesh, streams);
  const heights = computeElevation(mesh, plates, s, streams("elevation"));
  raiseIsles(mesh, heights, chains.flat(), streams("chains").fork("coasts"));
  const widest = TOO_WIDE * cells[0] * cells[0];
  for (let c = 0; c < mesh.cellCount; c++) {
    if (heights[c]! >= 0 && mesh.area[c]! > widest) heights[c] = DROWNED;
  }
  return { mesh, plates, heights, hotSpots: chains.map(([first]) => mesh.cellAt(first!)) };
}

/** Which cells a place gets: 0 where land may be, 1 on the sea around it, 2 on the open sea. */
function levelsAround(
  rough: RoundMesh,
  lands: Float32Array,
  isles: readonly Isle[],
  coastKm: number,
): (p: Place) => number {
  const mayBeLand = new Uint8Array(rough.cellCount);
  for (let c = 0; c < rough.cellCount; c++) {
    const at = placeOf(rough, c);
    const onIsle = (i: Isle): boolean => kmBetween(rough, at, i) < ISLE_REACH * i.km;
    if (lands[c]! > MAY_BE_LAND || isles.some(onIsle)) mayBeLand[c] = 1;
  }
  for (const isle of isles) mayBeLand[rough.cellAt(isle)] = 1;
  const inner = LAND_REACH * FIRST_KM;
  const outer = inner + COAST_REACH * coastKm;
  const km = kmToNearest(rough, (c) => mayBeLand[c] === 1, { limit: outer });
  return (p) => {
    const d = km[rough.cellAt(p)]!;
    return d <= inner ? 0 : d <= outer ? 1 : 2;
  };
}

/** The same plates on finer cells, their borders as crooked as those allow. */
function finerPlates(
  rough: RoundMesh,
  { plateOf, plates }: PlateMap,
  mesh: RoundMesh,
  streams: StreamFactory,
): PlateMap {
  // Away from its border a plate stays as it is.
  const toBorder = kmToNearest(
    rough,
    (c) => {
      for (let k = rough.neighborStart[c]!; k < rough.neighborStart[c + 1]!; k++) {
        if (plateOf[rough.neighborList[k]!] !== plateOf[c]) return true;
      }
      return false;
    },
    { limit: 4 * FIRST_KM },
  );
  const noise = createMapNoise(mesh, streams("plates.fine"));
  const finer = new Uint16Array(mesh.cellCount);
  const at = { x: 0, y: 0, z: 0 };
  for (let c = 0; c < mesh.cellCount; c++) {
    at.x = mesh.spaceX[c]!;
    at.y = mesh.spaceY[c]!;
    at.z = mesh.spaceZ[c]!;
    let r = rough.cellAt(at);
    if (toBorder[r]! < Infinity) {
      r = rough.cellAt(warpedPlace(mesh, c, noise, BEND * FIRST_KM, BEND_KM), r);
    }
    finer[c] = plateOf[r]!;
  }
  joinPieces(mesh, finer, plates.length);
  return { plateOf: finer, plates };
}
