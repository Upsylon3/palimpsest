import {
  GENERATOR_VERSION,
  asFlat,
  displayName,
  type Flat,
  type FlatMeshData,
  type ProgressEvent,
  type World,
  type WorldSoFar,
} from "@palimpsest/core";
import type { LevelView } from "../map/atlas/level-view.js";
import { buildHeightGrid, type HeightGrid } from "../map/atlas/relief.js";
import { buildAtlasScene, type AtlasScene } from "../map/atlas/scene.js";
import type { WorldSize } from "../map/camera.js";
import { buildBorderChains, type BorderSet } from "../map/overlay/borders.js";
import { baseScale } from "../map/tiles.js";
import { sphereOf } from "../state/year-state.js";

/** Border chains with only the points that show: chain `i` has those from `start[i]` to `start[i + 1]`. */
export interface ThinBorders {
  /** The province on the left of each chain, and the one on its right (-1 for water). */
  a: Int32Array;
  b: Int32Array;
  start: Int32Array;
  /** x,y in km. */
  points: Float32Array;
}

/** Who rules and who lives where in one year of a world in the making. */
export interface ShowYear {
  year: number;
  /** Per province its living realm, and the realm whose colour that one wears; -1 for none. */
  owner: Int16Array;
  sphere: Int16Array;
  /** Per province the people that lives there; -1 for nobody. */
  people: Int16Array;
  /** x,y in km of every living settlement, and its `SettlementRole`. */
  places: Float32Array;
  roles: Uint8Array;
}

/** A people's name at its homeland, km. */
export interface ShowName {
  people: number;
  text: string;
  x: number;
  y: number;
  /** The province it comes from. */
  home: number;
}

/** A piece of a world in the making, as the page draws it. */
export type ShowPart =
  /** The heights: first as they are thrown up, then worn down. */
  | { kind: "heights"; heights: HeightGrid }
  /** Coasts, lakes and rivers as the finished map draws them at a tile level. */
  | { kind: "lines"; view: LevelView; land: Pick<AtlasScene, "heights" | "climate"> }
  | { kind: "borders"; borders: ThinBorders }
  | { kind: "names"; names: ShowName[] }
  | { kind: "year"; state: ShowYear };

/** What the show needs on its way and the finished map needs too: it is made only once. */
export interface MadeEarly {
  scene?: AtlasScene;
  borders?: BorderSet;
}

/** Points of a border nearer than this to the last one, in px, are left out. */
const THIN_PX = 0.7;

/** The chains with the points that show at `kmPerPx`; both ends of each always stay. */
export function thinBorders({ chains }: Pick<BorderSet, "chains">, kmPerPx: number): ThinBorders {
  const near = (THIN_PX * kmPerPx) ** 2;
  const start = new Int32Array(chains.length + 1);
  const points: number[] = [];
  chains.forEach(({ points: p }, i) => {
    for (let k = 0; k < p.length; k += 2) {
      const x = p[k]!;
      const y = p[k + 1]!;
      const last = points.length;
      const isEnd = k === 0 || k === p.length - 2;
      if (!isEnd && (x - points[last - 2]!) ** 2 + (y - points[last - 1]!) ** 2 < near) continue;
      points.push(x, y);
    }
    start[i + 1] = points.length / 2;
  });
  return {
    a: Int32Array.from(chains, (c) => c.a),
    b: Int32Array.from(chains, (c) => c.b),
    start,
    points: Float32Array.from(points),
  };
}

function namesOf(soFar: Flat<WorldSoFar>): ShowName[] {
  const { geography, provinces, society } = soFar;
  const world = { generatorVersion: GENERATOR_VERSION, ...soFar } as World;
  return society!.peoples.map(({ id, originProvince }) => {
    const { seat } = provinces!.provinces[originProvince]!;
    return {
      people: id,
      text: displayName(world, { kind: "people", id }, 0),
      x: geography.mesh.x[seat]!,
      y: geography.mesh.y[seat]!,
      home: originProvince,
    };
  });
}

function yearOf({ geography, society, state }: Flat<WorldSoFar>, year: number): ShowYear {
  const s = state!;
  const owner = Int16Array.from(s.provinceOwner, (r) => (r >= 0 && s.realmAlive[r] === 1 ? r : -1));
  const people = Int16Array.from(s.provincePeople, (p, i) =>
    s.provincePopulation[i]! > 0 ? p : -1,
  );
  const { settlements } = society!.history;
  const places: number[] = [];
  const roles: number[] = [];
  for (let i = 0; i < settlements.length; i++) {
    if (s.settlementAlive[i] !== 1) continue;
    const { cell } = settlements[i]!;
    places.push(geography.mesh.x[cell]!, geography.mesh.y[cell]!);
    roles.push(s.settlementRole[i]!);
  }
  return {
    year,
    owner,
    sphere: owner.map((r) => (r < 0 ? -1 : sphereOf(s, r))),
    people,
    places: Float32Array.from(places),
    roles: Uint8Array.from(roles),
  };
}

/**
 * Cuts the pieces of the show out of the generator's progress, for a map at tile level `level`.
 * The atlas's lines and the borders are made here, as soon as they can be, and left in `early`.
 */
export function showParts(level: number, early: MadeEarly): (e: ProgressEvent) => ShowPart[] {
  let mesh: FlatMeshData | undefined;
  let size: WorldSize = { width: 1, height: 1 };
  return (e) => {
    if (e.mesh?.kind === "flat") {
      mesh = e.mesh;
      size = { width: mesh.width, height: mesh.height };
    }
    if (e.preview && mesh) {
      const { elevation } = e.preview;
      return [{ kind: "heights", heights: buildHeightGrid({ mesh, elevation }, 1) }];
    }
    if (!e.soFar) return [];
    const soFar = asFlat(e.soFar);
    if (e.stage === "regions") {
      const scene = (early.scene = buildAtlasScene(soFar));
      const view = scene.levels[Math.min(level, scene.levels.length - 1)]!;
      return [{ kind: "lines", view, land: { heights: scene.heights, climate: scene.climate } }];
    }
    if (e.stage === "provinces" && early.scene) {
      const { geography, provinces } = soFar;
      const { coastlines, lakeShores } = early.scene.waters;
      const shores = [...coastlines, ...lakeShores];
      early.borders = buildBorderChains({ geography, provinces: provinces! }, shores);
      const kmPerPx = 1 / (baseScale(size) * 2 ** level);
      return [{ kind: "borders", borders: thinBorders(early.borders, kmPerPx) }];
    }
    if (e.stage === "peoples") {
      return [
        { kind: "names", names: namesOf(soFar) },
        { kind: "year", state: yearOf(soFar, 0) },
      ];
    }
    return e.year === undefined ? [] : [{ kind: "year", state: yearOf(soFar, e.year) }];
  };
}
