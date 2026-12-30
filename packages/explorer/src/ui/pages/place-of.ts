import {
  GOODS,
  away2,
  craftOpen,
  findRanges,
  isElsewhere,
  middleOf,
  placeOf as placeOfCell,
  roadCourse,
  sourceOpen,
  type EntityRef,
  type Place,
  type World,
  type YearState,
} from "@palimpsest/core";
import type { OverlayScene } from "../../map/overlay/overlay-scene.js";
import { provincesOf } from "./facts/common.js";

/**
 * Where an entity is, for a page to pan to; null when it is no place, or not on this sheet of a
 * planet. With the scene of a flat map it is where the map draws it.
 */
export function placeOf(
  world: World,
  scene: Pick<OverlayScene, "spotXY"> | null,
  ref: EntityRef,
  state: YearState,
): Place | null {
  const mesh = world.geography.mesh;
  const h = world.society.history;
  const at = (cell: number): Place | null => {
    if (cell < 0 || cell >= mesh.cellCount || isElsewhere(mesh, cell)) return null;
    if (scene === null) return placeOfCell(mesh, cell);
    return { x: scene.spotXY[2 * cell]!, y: scene.spotXY[2 * cell + 1]!, z: 0 };
  };
  /** The cell of a set that lies nearest the set's mean point. */
  const middle = (cells: ArrayLike<number>): Place | null => {
    const mean = middleOf(mesh, cells);
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < cells.length; i++) {
      const d = away2(mesh, mean, cells[i]!);
      if (d < bestD) {
        best = cells[i]!;
        bestD = d;
      }
    }
    return at(best);
  };
  const cellsWhere = (labels: ArrayLike<number>, id: number): number[] => {
    const out: number[] = [];
    for (let c = 0; c < labels.length; c++) if (labels[c] === id) out.push(c);
    return out;
  };
  switch (ref.kind) {
    case "settlement":
      return at(h.settlements[ref.id]?.cell ?? -1);
    case "province":
      return at(world.provinces.provinces[ref.id]?.seat ?? -1);
    case "people":
      return placeOf(
        world,
        scene,
        { kind: "province", id: world.society.peoples[ref.id]?.originProvince ?? -1 },
        state,
      );
    case "realm": {
      const capital = state.realmCapital[ref.id] ?? -1;
      if (capital >= 0 && state.realmAlive[ref.id] === 1) {
        return placeOf(world, scene, { kind: "settlement", id: capital }, state);
      }
      const owned = provincesOf(state, (p) => state.provinceOwner[p] === ref.id)[0];
      if (owned !== undefined) return placeOf(world, scene, { kind: "province", id: owned }, state);
      return at(h.events.get(h.realms[ref.id]?.foundingEvent ?? -1)?.cell ?? -1);
    }
    case "event": {
      const e = h.events.get(ref.id);
      if (e === undefined) return null;
      if (e.cell >= 0) return at(e.cell);
      return placeOf(world, scene, { kind: "province", id: e.province }, state);
    }
    case "landmass":
      return middle(cellsWhere(world.geography.landmassOf, ref.id));
    case "water":
      return middle(cellsWhere(world.geography.waterBodyOf, ref.id));
    case "lake":
      return middle(world.geography.hydrology.lakes.find((l) => l.id === ref.id)?.cells ?? []);
    case "river": {
      const cells = world.geography.hydrology.rivers.find((r) => r.id === ref.id)?.cells;
      return cells === undefined ? null : at(cells[Math.floor(cells.length / 2)] ?? -1);
    }
    case "range": {
      const r = findRanges(world);
      if (ref.id < 0 || ref.id + 1 >= r.start.length) return null;
      return middle(r.cells.subarray(r.start[ref.id]!, r.start[ref.id + 1]!));
    }
    case "volcano":
      return at(world.geography.volcanoes[ref.id] ?? -1);
    case "character": {
      const province = h.characters.get(ref.id)?.birthProvince ?? -1;
      return placeOf(world, scene, { kind: "province", id: province }, state);
    }
    case "dynasty":
      return placeOf(
        world,
        scene,
        { kind: "settlement", id: h.dynasties[ref.id]?.seat ?? -1 },
        state,
      );
    case "religion": {
      const r = h.religions[ref.id];
      if (r === undefined) return null;
      const site = r.holySites[0];
      if (site !== undefined) return placeOf(world, scene, { kind: "settlement", id: site }, state);
      return placeOf(world, scene, { kind: "people", id: r.people }, state);
    }
    case "landmark":
      return at(h.landmarks[ref.id]?.cell ?? -1);
    case "book":
      return at(h.settlements[h.books[ref.id]?.settlement ?? -1]?.cell ?? -1);
    case "treasure": {
      // Where it lies in the year, or was last seen.
      const t = h.treasures[ref.id];
      const stay = t?.stays.filter((s) => s.from <= state.year).at(-1);
      return at(h.settlements[stay?.settlement ?? t?.settlement ?? -1]?.cell ?? -1);
    }
    case "good": {
      // The greatest town that makes it, or the land of a source of it.
      const good = GOODS[ref.id];
      const { year } = state;
      const towns = h.crafts.filter((c) => c.good === good && craftOpen(c, year));
      const size = (id: number): number => state.settlementPopulation[id]!;
      towns.sort((a, b) => size(b.settlement) - size(a.settlement));
      if (towns[0] !== undefined)
        return placeOf(world, scene, { kind: "settlement", id: towns[0].settlement }, state);
      const source = h.sources.find((x) => x.good === good && sourceOpen(x, year));
      return source === undefined
        ? null
        : placeOf(world, scene, { kind: "province", id: source.provinces[0]! }, state);
    }
    case "road": {
      const road = h.roads[ref.id];
      const stops = road === undefined ? [] : roadCourse(road, state.year).stops;
      const middle = { kind: "settlement", id: stops[stops.length >> 1] ?? -1 } as const;
      return placeOf(world, scene, middle, state);
    }
    case "route":
      return placeOf(world, scene, { kind: "settlement", id: h.routes[ref.id]?.from ?? -1 }, state);
    case "epidemic":
      return placeOf(
        world,
        scene,
        { kind: "settlement", id: h.epidemics[ref.id]?.origin ?? -1 },
        state,
      );
    case "innovation":
      return placeOf(
        world,
        scene,
        { kind: "province", id: h.innovations[ref.id]?.province ?? -1 },
        state,
      );
    default:
      return null;
  }
}
