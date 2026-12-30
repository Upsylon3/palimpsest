import { Biome } from "../biomes/biomes";
import type { FlatMeshData, RoundMeshData } from "../geometry/mesh";
import { away2 } from "../geometry/place";
import type { Events } from "../history/events";
import { findRanges } from "../history/features";
import type { EventType, HistoryEvent } from "../history/types";
import type { Hydrology, Lake, River } from "../hydrology/hydrology";
import { Listed } from "../list/list";
import { dsin } from "../math/dmath";
import { span } from "../math/span";
import type { FlatGeography, FlatWorld, World } from "../world/types";
import type { Atlas } from "./atlas";
import { Flattener, type Frame } from "./frame";

/**
 * A part of a planet as a flat world, for drawing: the map and the plans of towns do that as with
 * any other. Whoever wants figures, ranks or words asks the planet, since a sheet knows nothing
 * about the lands of a province elsewhere.
 */
export interface Sheet {
  /** Its number in `Atlas.plans`. */
  plan: number;
  /**
   * Its cells, lands, waters, rivers, ranges and volcanoes have numbers of their own; provinces,
   * settlements, realms, events and all else have those of the planet. Of an event only the cell is
   * the sheet's: a river or a volcano that it tells of has the planet's number.
   */
  world: FlatWorld;
  /**
   * The planet's cell for each cell, ascending. The last one has -1: it lies far off the map and
   * stands for all places elsewhere.
   */
  cellOf: Int32Array;
  /** The cell of the sheet for one of the planet: its last one for all that lie elsewhere. */
  placed: (cell: number) => number;
  /**
   * The planet's number of each thing that is numbered anew. What leaves the sheet and comes back,
   * as a river can, is there twice.
   */
  planetIds: Record<"landmass" | "water" | "lake" | "river" | "range" | "volcano", Int32Array>;
}

/**
 * So far beyond the frame cells are taken, too, as a share of the radius: 200 km on a full planet.
 * With large cells it is so many of them, for what leaves the sheet to go on out of sight.
 */
const BEYOND = 0.0314;
const CELLS_BEYOND = 3;
/** Where the last cell lies, km, and the depth of the sea there, m. */
const FAR_OFF = -1e6;
const DEEP = -4000;
/** The cells of the rim are sea at least so deep, m. */
const RIM_DEPTH = -100;
/** How many cells and how many records are done in one step, for a few ms of work. */
const CELLS = 1 << 15;
const RECORDS = 1 << 12;

/** Does something for 0 to `n`, so many at a time. */
function* inSteps(
  n: number,
  step: number,
  work: (from: number, to: number) => void,
): Generator<void> {
  for (let from = 0; from < n; from += step) {
    work(from, Math.min(n, from + step));
    yield;
  }
}

/** The log of a planet with the cells of a sheet. */
class SheetEvents extends Listed<HistoryEvent> implements Events {
  constructor(
    private readonly log: Events,
    private readonly placed: (cell: number) => number,
  ) {
    super();
  }

  get length(): number {
    return this.log.length;
  }

  get(id: number): HistoryEvent | undefined {
    const event = this.log.get(id);
    return event && this.moved(event);
  }

  year(id: number): number {
    return this.log.year(id);
  }

  type(id: number): EventType {
    return this.log.type(id);
  }

  of(...types: EventType[]): HistoryEvent[] {
    return this.log.of(...types).map((event) => this.moved(event));
  }

  private moved(event: HistoryEvent): HistoryEvent {
    return { ...event, cell: this.placed(event.cell) };
  }
}

/** The cells of a sheet, and what the planet has there. */
class Cells {
  /** The number of the last one, which stands for all places elsewhere. */
  readonly elsewhere: number;

  constructor(
    readonly mesh: FlatMeshData,
    readonly cellOf: Int32Array,
    /** The number on the sheet of each cell of the planet, -1 for those that are not on it. */
    readonly there: Int32Array,
    /** Those with a neighbour that is not on the sheet, which become sea. */
    readonly rim: readonly number[],
  ) {
    this.elsewhere = cellOf.length - 1;
  }

  /** The number on the sheet of a cell that keeps what it holds. */
  readonly placed = (c: number): number => {
    if (c < 0) return c;
    const i = this.there[c]!;
    return i < 0 || this.mesh.isMapEdge[i] === 1 ? this.elsewhere : i;
  };

  /** Those of some cells that are on the sheet and keep what they hold. */
  inside(cells: Int32Array): Int32Array {
    return cells.map(this.placed).filter((i) => i !== this.elsewhere);
  }

  /** What the planet has in each cell. The last one has `none`, and so has the rim unless it keeps its own. */
  *take<T extends Uint8Array | Uint16Array | Int32Array | Float32Array | Float64Array>(
    of: T,
    none: number,
    rimKeeps = false,
  ): Generator<void, T> {
    const { cellOf, elsewhere } = this;
    const out = new (of.constructor as new (length: number) => T)(cellOf.length);
    yield* inSteps(elsewhere, 2 * CELLS, (from, to) => {
      for (let i = from; i < to; i++) out[i] = of[cellOf[i]!]!;
    });
    if (!rimKeeps) for (const i of this.rim) out[i] = none;
    out[elsewhere] = none;
    return out;
  }
}

/** Numbers anew, in their old order, the things of which `of` has one per cell. Gives their old numbers. */
function* renumber(of: Int32Array, count: number): Generator<void, Int32Array> {
  const numberOf = new Int32Array(count).fill(-1);
  for (let i = 0; i < of.length; i++) if (of[i]! >= 0) numberOf[of[i]!] = 0;
  const old: number[] = [];
  for (let id = 0; id < count; id++) if (numberOf[id] === 0) numberOf[id] = old.push(id) - 1;
  yield;
  for (let i = 0; i < of.length; i++) if (of[i]! >= 0) of[i] = numberOf[of[i]!]!;
  yield;
  return Int32Array.from(old);
}

/** Takes the cells of a frame, and those a little beyond it, and lays them out flat. */
function* layOut(planet: RoundMeshData, frame: Frame, spacing: number): Generator<void, Cells> {
  const { cellCount, radius, spaceX, spaceY, spaceZ } = planet;
  const flat = new Flattener(frame, radius);
  const beyond = Math.max(BEYOND * radius, CELLS_BEYOND * spacing);
  /** Whatever is farther from the middle, straight, is not among them. */
  const most = 2 * radius * dsin((span(frame.width, frame.height) / 2 + 2 * beyond) / (2 * radius));

  const there = new Int32Array(cellCount).fill(-1);
  let n = 0;
  let sides = 0;
  yield* inSteps(cellCount, 2 * CELLS, (from, to) => {
    for (let c = from; c < to; c++) {
      if (away2(planet, frame.middle, c) > most * most) continue;
      flat.put(spaceX[c]!, spaceY[c]!, spaceZ[c]!);
      if (!flat.isInside(beyond)) continue;
      there[c] = n++;
      sides += planet.neighborStart[c + 1]! - planet.neighborStart[c]!;
    }
  });
  const cellOf = new Int32Array(n + 1);
  const x = new Float64Array(n + 1);
  const y = new Float64Array(n + 1);
  const neighborStart = new Int32Array(n + 2);
  const neighborList = new Int32Array(sides);
  yield;
  const polygonStart = new Int32Array(n + 2);
  const polygonX = new Float64Array(sides);
  yield;
  const polygonY = new Float64Array(sides);
  const area = new Float64Array(n + 1);
  const isMapEdge = new Uint8Array(n + 1);
  const rim: number[] = [];
  yield;
  let [links, corners] = [0, 0];
  const isCorner = (i: number): boolean => polygonX[i] === flat.x && polygonY[i] === flat.y;
  yield* inSteps(cellCount, CELLS / 4, (from, to) => {
    for (let c = from; c < to; c++) {
      const i = there[c]!;
      if (i < 0) continue;
      cellOf[i] = c;
      flat.put(spaceX[c]!, spaceY[c]!, spaceZ[c]!);
      x[i] = flat.x;
      y[i] = flat.y;
      const first = corners;
      // On the map y points down, so there the sides run the other way round.
      for (let k = planet.neighborStart[c + 1]! - 1; k >= planet.neighborStart[c]!; k--) {
        const next = there[planet.neighborList[k]!]!;
        if (next >= 0) neighborList[links++] = next;
        else isMapEdge[i] = 1;
        const v = planet.corner[k]!;
        flat.put(planet.cornerX[v]!, planet.cornerY[v]!, planet.cornerZ[v]!);
        // Where four cells meet, two corners lie in one place.
        if (corners > first && isCorner(corners - 1)) continue;
        polygonX[corners] = flat.x;
        polygonY[corners++] = flat.y;
      }
      if (isCorner(first)) corners--;
      neighborStart[i + 1] = links;
      polygonStart[i + 1] = corners;
      area[i] = planet.area[c]!;
      if (isMapEdge[i] === 1) rim.push(i);
    }
  });
  cellOf[n] = -1;
  x[n] = FAR_OFF;
  y[n] = FAR_OFF;
  neighborStart[n + 1] = links;
  polygonStart[n + 1] = corners;
  isMapEdge[n] = 1;
  const mesh: FlatMeshData = {
    kind: "flat",
    width: frame.width,
    height: frame.height,
    cellCount: n + 1,
    x,
    y,
    area,
    neighborStart,
    neighborList: neighborList.subarray(0, links),
    polygonStart,
    polygonX: polygonX.subarray(0, corners),
    polygonY: polygonY.subarray(0, corners),
    isMapEdge,
    // As on the planet, whose cells of land are so far apart.
    landCellKm2: (Math.sqrt(3) / 2) * spacing * spacing,
  };
  yield;
  return new Cells(mesh, cellOf, there, rim);
}

/** The lakes and rivers of a sheet, and the planet's numbers of them. */
function* cutWaters(
  planet: Hydrology,
  cells: Cells,
): Generator<void, { hydrology: Hydrology; lake: Int32Array; river: Int32Array }> {
  const { placed, there, elsewhere } = cells;
  const { neighborStart, neighborList } = cells.mesh;
  const lakeOf = yield* cells.take(planet.lakeOf, -1);
  const lakeIds = yield* renumber(lakeOf, planet.lakes.length);
  const lakes = Array.from(lakeIds, (planetId, id): Lake => {
    const lake = { ...planet.lakes[planetId]!, id };
    lake.cells = cells.inside(lake.cells);
    lake.outlet = lake.outlet < 0 ? -1 : there[lake.outlet]!;
    const { outlet } = lake;
    const beside = neighborList.subarray(neighborStart[outlet], neighborStart[outlet + 1]);
    return outlet >= 0 && beside.some((c) => lakeOf[c] === id)
      ? lake
      : { ...lake, endorheic: true, outlet: -1, outflow: 0 };
  });
  yield;
  const discharge = yield* cells.take(planet.discharge, 0);
  const downhill = yield* cells.take(planet.downhill, -1);
  for (let i = 0; i < elsewhere; i++) if (downhill[i]! >= 0) downhill[i] = there[downhill[i]!]!;
  yield;

  // A river that leaves the sheet ends in the sea of the rim. Where it comes back, another begins.
  const rivers: River[] = [];
  const riverIds: number[] = [];
  const firstOf = new Int32Array(planet.rivers.length);
  yield* inSteps(planet.rivers.length, RECORDS / 4, (first, end) => {
    for (const river of planet.rivers.slice(first, end)) {
      firstOf[river.id] = rivers.length;
      let from = 0;
      while (from < river.cells.length) {
        let to = from;
        while (to < river.cells.length && placed(river.cells[to]!) !== elsewhere) to++;
        const isEnd = to === river.cells.length;
        const own = river.cells.slice(from, to).map((c) => there[c]!);
        from = to + 1;
        // The last cell of a river that joins another is the other's.
        const isJoined = isEnd && river.endsIn === "river";
        if (own.length < (isJoined ? 2 : 1)) continue;
        const last = own[own.length - 1]!;
        let joins = -1;
        if (isJoined) {
          joins = firstOf[river.joins]!;
          while (!rivers[joins]!.cells.includes(last)) joins++;
        }
        const isInSea = !isEnd || (river.endsIn === "lake" && lakeOf[downhill[last]!]! < 0);
        rivers.push({
          id: riverIds.push(river.id) - 1,
          cells: own,
          endsIn: isInSea ? "sea" : river.endsIn,
          joins,
          dischargeAtEnd: isEnd ? river.dischargeAtEnd : discharge[last]!,
        });
      }
    }
  });
  const dryBasins = cells.inside(planet.dryBasins);
  return {
    hydrology: { downhill, discharge, lakeOf, lakes, rivers, dryBasins },
    lake: lakeIds,
    river: Int32Array.from(riverIds),
  };
}

/**
 * Cuts a sheet out of a planet, a few ms of work at a time (at most about 10, for the ranges of a
 * full planet), so that a page can draw in between. Its rim becomes sea, so that every coast closes
 * and every river has a mouth, out of sight.
 */
export function* cutting(world: World, atlas: Atlas, plan: number): Generator<void, Sheet> {
  const { geography: g, land, provinces: map, society } = world;
  const frame = atlas.plans[plan]!;
  if (g.mesh.kind !== "round") throw new TypeError("a flat map has no sheets");
  const cells = yield* layOut(g.mesh, frame, world.settings.spacing);
  const { placed, rim, elsewhere } = cells;
  const settings = { ...world.settings, width: frame.width, height: frame.height };

  const elevation = yield* cells.take(g.elevation, DEEP, true);
  for (const i of rim) elevation[i] = Math.min(elevation[i]!, RIM_DEPTH);
  const landmassOf = yield* cells.take(g.landmassOf, -1);
  const landIds = yield* renumber(landmassOf, g.landmasses.length);
  const waterBodyOf = yield* cells.take(g.waterBodyOf, -1, true);
  for (const i of rim) if (g.waterBodies[waterBodyOf[i]!]?.kind === "lake") waterBodyOf[i] = -1;
  const waterIds = yield* renumber(waterBodyOf, g.waterBodies.length);
  const waters = yield* cutWaters(g.hydrology, cells);
  const volcanoIds = [...g.volcanoes.keys()].filter((v) => placed(g.volcanoes[v]!) !== elsewhere);
  const geography: FlatGeography = {
    ...g,
    mesh: cells.mesh,
    isLand: yield* cells.take(g.isLand, 0),
    elevation,
    plateOf: yield* cells.take(g.plateOf, 0, true),
    latitude: yield* cells.take(g.latitude, 0, true),
    temperature: yield* cells.take(g.temperature, 0, true),
    precipitation: yield* cells.take(g.precipitation, 0, true),
    hydrology: waters.hydrology,
    biome: yield* cells.take(g.biome, Biome.Ocean),
    landmassOf,
    landmasses: Array.from(landIds, (planetId, id) => ({ ...g.landmasses[planetId]!, id })),
    waterBodyOf,
    waterBodies: Array.from(waterIds, (planetId, id) => ({ ...g.waterBodies[planetId]!, id })),
    volcanoes: cells.inside(g.volcanoes),
  };
  yield;
  // A range can fall apart at the rim, but no two grow together.
  const ranges = findRanges({ geography, settings });
  yield;
  const { rangeOf } = findRanges(world);
  yield;
  const planetIds: Sheet["planetIds"] = {
    landmass: landIds,
    water: waterIds,
    lake: waters.lake,
    river: waters.river,
    range: ranges.start.slice(0, -1).map((at) => rangeOf[cells.cellOf[ranges.cells[at]!]!]!),
    volcano: Int32Array.from(volcanoIds),
  };

  // The records name their cells.
  const landOf = new Int32Array(g.landmasses.length).fill(-1);
  landIds.forEach((planetId, id) => (landOf[planetId] = id));
  const provinces: typeof map.provinces = [];
  yield* inSteps(map.provinces.length, RECORDS / 8, (from, to) => {
    for (const p of map.provinces.slice(from, to)) {
      const [landmass, seat] = [landOf[p.landmass]!, placed(p.seat)];
      provinces.push({ ...p, landmass, seat, cells: cells.inside(p.cells) });
    }
  });
  const { features, history } = society;
  const settlements: typeof history.settlements = [];
  yield* inSteps(history.settlements.length, RECORDS, (from, to) => {
    for (const s of history.settlements.slice(from, to))
      settlements.push({ ...s, cell: placed(s.cell) });
  });
  const landmarks: typeof history.landmarks = [];
  yield* inSteps(history.landmarks.length, RECORDS, (from, to) => {
    for (const l of history.landmarks.slice(from, to))
      landmarks.push({ ...l, cell: placed(l.cell), course: l.course.map(placed) });
  });
  const named = (names: Int32Array, ids: Int32Array): Int32Array => ids.map((id) => names[id]!);
  return {
    plan,
    cellOf: cells.cellOf,
    placed,
    planetIds,
    world: {
      ...world,
      settings,
      geography,
      land: {
        fertility: yield* cells.take(land.fertility, 0),
        capacity: yield* cells.take(land.capacity, 0),
        resources: yield* cells.take(land.resources, 0),
        siteQuality: yield* cells.take(land.siteQuality, 0),
      },
      provinces: { ...map, provinceOf: yield* cells.take(map.provinceOf, -1), provinces },
      society: {
        ...society,
        features: {
          ...features,
          landmass: named(features.landmass, planetIds.landmass),
          waterBody: named(features.waterBody, planetIds.water),
          lake: named(features.lake, planetIds.lake),
          river: named(features.river, planetIds.river),
          range: named(features.range, planetIds.range),
          volcano: named(features.volcano, planetIds.volcano),
        },
        history: {
          ...history,
          events: new SheetEvents(history.events, placed),
          settlements,
          landmarks,
        },
      },
    },
  };
}

/** The same, all at once. */
export function cutSheet(world: World, atlas: Atlas, plan: number): Sheet {
  const steps = cutting(world, atlas, plan);
  for (;;) {
    const { done, value } = steps.next();
    if (done === true) return value;
  }
}
