import type { Mesh } from "../geometry/mesh";
import { MinHeap } from "../util/min-heap";
import { computeDrainage, type Drainage } from "./drainage";

/** Seconds in a Julian year; converts mm/yr over km² into m³/s together with the 1000 factor. */
export const SECONDS_PER_YEAR = 31_557_600;

/** Converts a depth in mm/yr spread over an area in km² into a flow in m³/s. */
export const MM_KM2_TO_M3S = 1000 / SECONDS_PER_YEAR;

/** A depression is a lake only if some cell lies more than this below its filled surface, m. */
const MIN_LAKE_DEPTH = 5;

/** Cells less than this far below the filled surface are dry margin, not water, m. */
const SHORE_DEPTH = 0.5;

export interface Lake {
  id: number;
  /** Ascending cell indices. */
  cells: Int32Array;
  /** Water surface, m. */
  surface: number;
  endorheic: boolean;
  /** Cell the lake spills into; -1 when endorheic. */
  outlet: number;
  /** m³/s reaching the lake, its own cells' runoff included. */
  inflow: number;
  /** m³/s leaving through the outlet; 0 when endorheic. */
  outflow: number;
}

export interface LakeResolution {
  /** Final drainage; -1 for sea and sink cells. */
  downhill: Int32Array;
  /** m³/s; see `computeHydrology`. */
  discharge: Float32Array;
  /** Lake id per cell, -1 outside lakes. */
  lakeOf: Int32Array;
  lakes: Lake[];
  /** Sink cell of each dry basin, ascending. */
  dryBasins: Int32Array;
  /** Drainage passes run, over both stages of the loop. */
  iterations: number;
  /** Passes before the one-off resize of endorheic lakes and dry basins. */
  iterationsBeforeResize: number;
  /** Endorheic lakes that kept their whole depression at the resize (inflow above its evaporation). */
  keptWhole: number;
}

/** Yearly evaporation off open water, mm/yr, for a mean temperature in °C. */
export function lakeEvaporation(meanTemperature: number): number {
  return Math.min(2500, Math.max(200, 400 + 60 * meanTemperature));
}

/** A sink: an endorheic lake (`dry` false) or a single-cell dry basin, sized inside `detect`. */
interface Sink {
  /** The depression it was detected with, ascending cells. */
  detect: Int32Array;
  deepest: number;
  /** Evaporation rate over the depression, mm/yr. */
  rate: number;
  dry: boolean;
  /** Ascending cells that hold water (just the sink cell when dry). */
  kept: Int32Array;
  surface: number;
}

interface OpenLake {
  cells: Int32Array;
  outlet: number;
  /** Evaporation, m³/s. */
  loss: number;
  /** Evaporation rate, mm/yr. */
  rate: number;
  inflow: number;
  remaining: number;
}

/**
 * Settles where lakes sit and how much water each one passes on, given the water entering every
 * land cell (`runoff`, m³/s; 0 for sea cells).
 *
 * Every pass floods the terrain from the sea and the sinks found so far, takes each depression
 * with a cell deeper than 5 m as an open lake (shore at 0.5 m, routed to its lowest exit), and
 * accumulates flow upstream first. A lake whose inflow cannot cover its own evaporation is
 * endorheic: the next pass makes it a sink, shrunk to the area its inflow can sustain (or a
 * single dry cell when that is under half a cell). Once no new lake goes dry, every sink is
 * resized once from its final inflow and the loop runs on. Every other pass adds sinks only, so
 * it ends.
 *
 * Sinks can nest: once a lake has shrunk, another bowl of its depression may become a sink too.
 * If the resize takes the first lake over the deepest cell of the second, the second is part of
 * the first, which is not resized again for the water this adds.
 */
export function resolveLakes(
  mesh: Mesh,
  elevation: Float32Array,
  temperature: Float32Array,
  isSea: Uint8Array,
  runoff: Float64Array,
): LakeResolution {
  const n = mesh.cellCount;
  const outlet = isSea.slice();
  let sinks: Sink[] = [];
  const mark = new Uint8Array(n);
  let resized = false;
  let iterationsBeforeResize = 0;
  let keptWhole = 0;

  for (let iterations = 1; ; iterations++) {
    const drainage = computeDrainage(mesh, elevation, outlet);
    const { filled, downhill } = drainage;

    const { lakeIdx, open } = detectOpenLakes(mesh, elevation, temperature, outlet, drainage);

    // Accumulate upstream first; a lake forwards its surplus once its last cell is done.
    const acc = accumulateThroughLakes(isSea, runoff, drainage, lakeIdx, open);

    const dry = open.filter((lake) => lake.inflow < lake.loss);
    if (dry.length === 0) {
      if (resized || sinks.length === 0) {
        if (!resized) iterationsBeforeResize = iterations;
        return assemble(mesh, isSea, filled, downhill, acc, open, sinks, {
          iterations,
          iterationsBeforeResize,
          keptWhole,
        });
      }
      // One resize from the settled inflows, inside each sink's own depression.
      resized = true;
      iterationsBeforeResize = iterations;
      const inflow = sinks.map((sink) => {
        let sum = 0;
        for (const c of sink.kept) sum += acc[c]!;
        return sum;
      });
      for (const sink of sinks) for (const c of sink.kept) outlet[c] = 0;
      sinks = sinks.filter((sink, i) => {
        const area = inflow[i]! / (sink.rate * MM_KM2_TO_M3S);
        let total = 0;
        for (const c of sink.detect) total += mesh.area[c]!;
        const whole = !sink.dry && area >= total;
        const placed = placeSink(mesh, elevation, outlet, mark, sink, area);
        if (placed && whole) keptWhole++;
        return placed;
      });
      continue;
    }

    for (const lake of dry) {
      let deepest = lake.cells[0]!;
      for (const c of lake.cells) if (elevation[c]! < elevation[deepest]!) deepest = c;
      const sink: Sink = {
        detect: lake.cells,
        deepest,
        rate: lake.rate,
        dry: false,
        kept: new Int32Array(0),
        surface: 0,
      };
      placeSink(mesh, elevation, outlet, mark, sink, lake.inflow / (lake.rate * MM_KM2_TO_M3S));
      sinks.push(sink);
    }
  }
}

/**
 * Grows the water of `sink` from its deepest cell, lowest ground first, until it covers `area`
 * km² (resize), within the cells its detection found. Marks the cells it keeps as outlets.
 * `mark` is a zeroed scratch array of one byte per cell, zeroed again on return.
 *
 * Returns false, and changes nothing, if the sink would hold a lake but its deepest cell already
 * lies under the lake of another. A dry basin keeps its cell even there, as it does in worlds
 * that have been made already.
 */
function placeSink(
  mesh: Mesh,
  elevation: Float32Array,
  outlet: Uint8Array,
  mark: Uint8Array,
  sink: Sink,
  area: number,
): boolean {
  if (area < 0.5 * mesh.area[sink.deepest]!) {
    sink.dry = true;
    sink.kept = Int32Array.of(sink.deepest);
    sink.surface = elevation[sink.deepest]!;
    outlet[sink.deepest] = 1;
    return true;
  }
  if (outlet[sink.deepest] === 1) return false;
  for (const c of sink.detect) mark[c] = 1;
  const heap = new MinHeap(sink.detect.length);
  const kept: number[] = [];
  let keptArea = 0;
  let surface = -Infinity;
  heap.push(elevation[sink.deepest]!, sink.deepest);
  mark[sink.deepest] = 2;
  while (heap.size > 0 && keptArea < area) {
    const c = heap.peekValue();
    heap.pop();
    kept.push(c);
    keptArea += mesh.area[c]!;
    surface = Math.max(surface, elevation[c]!);
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      const nb = mesh.neighborList[k]!;
      if (mark[nb] === 1 && outlet[nb] === 0) {
        mark[nb] = 2;
        heap.push(elevation[nb]!, nb);
      }
    }
  }
  for (const c of sink.detect) mark[c] = 0;
  for (const c of kept) outlet[c] = 1;
  sink.dry = false;
  sink.kept = Int32Array.from(kept).sort();
  sink.surface = surface;
  return true;
}

/**
 * Open lakes (detection): connected depressions (shore at 0.5 m) with a cell deeper than 5 m,
 * found in ascending cell order, each with its outlet, area-weighted evaporation and loss.
 * `lakeIdx` gives each cell's lake, or -1.
 */
function detectOpenLakes(
  mesh: Mesh,
  elevation: Float32Array,
  temperature: Float32Array,
  outlet: Uint8Array,
  drainage: Drainage,
): { lakeIdx: Int32Array; open: OpenLake[] } {
  const n = mesh.cellCount;
  const { filled, downhill } = drainage;
  const lakeIdx = new Int32Array(n).fill(-1);
  const seen = new Uint8Array(n);
  const open: OpenLake[] = [];
  const wet = (c: number): boolean => outlet[c] === 0 && filled[c]! - elevation[c]! > SHORE_DEPTH;
  for (let seed = 0; seed < n; seed++) {
    if (seen[seed] === 1 || !wet(seed)) continue;
    const members: number[] = [seed];
    seen[seed] = 1;
    let deep = false;
    for (let i = 0; i < members.length; i++) {
      const c = members[i]!;
      if (filled[c]! - elevation[c]! > MIN_LAKE_DEPTH) deep = true;
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        const nb = mesh.neighborList[k]!;
        if (seen[nb] === 0 && wet(nb)) {
          seen[nb] = 1;
          members.push(nb);
        }
      }
    }
    if (!deep) continue;
    const id = open.length;
    for (const c of members) lakeIdx[c] = id;
    const cells = Int32Array.from(members).sort();
    let exit = -1;
    let area = 0;
    let heat = 0;
    for (const c of cells) {
      area += mesh.area[c]!;
      heat += mesh.area[c]! * temperature[c]!;
      const d = downhill[c]!;
      if (lakeIdx[d] === id) continue;
      if (exit < 0 || filled[d]! < filled[exit]! || (filled[d] === filled[exit] && d < exit)) {
        exit = d;
      }
    }
    const rate = lakeEvaporation(heat / area);
    open.push({
      cells,
      outlet: exit,
      loss: rate * area * MM_KM2_TO_M3S,
      rate,
      inflow: 0,
      remaining: cells.length,
    });
  }
  return { lakeIdx, open };
}

/** Flow accumulated upstream first; a lake forwards its surplus once its last cell is done. */
function accumulateThroughLakes(
  isSea: Uint8Array,
  runoff: Float64Array,
  drainage: Drainage,
  lakeIdx: Int32Array,
  open: OpenLake[],
): Float64Array {
  const n = isSea.length;
  const { downhill, order } = drainage;
  const acc = new Float64Array(n);
  for (let c = 0; c < n; c++) acc[c] = isSea[c] === 1 ? 0 : runoff[c]!;
  for (let k = 0; k < order.length; k++) {
    const c = order[k]!;
    const id = lakeIdx[c]!;
    if (id < 0) {
      const to = downhill[c]!;
      acc[to] = acc[to]! + acc[c]!;
      continue;
    }
    const lake = open[id]!;
    lake.inflow += acc[c]!;
    if (--lake.remaining === 0 && lake.inflow > lake.loss) {
      acc[lake.outlet] = acc[lake.outlet]! + lake.inflow - lake.loss;
    }
  }
  return acc;
}

function assemble(
  mesh: Mesh,
  isSea: Uint8Array,
  filled: Float32Array,
  downhill: Int32Array,
  acc: Float64Array,
  open: OpenLake[],
  sinks: Sink[],
  stats: { iterations: number; iterationsBeforeResize: number; keptWhole: number },
): LakeResolution {
  const n = mesh.cellCount;
  const found: Lake[] = [];
  const dryBasins: number[] = [];
  for (const lake of open) {
    let surface = -Infinity;
    for (const c of lake.cells) surface = Math.max(surface, filled[c]!);
    found.push({
      id: 0,
      cells: lake.cells,
      surface,
      endorheic: false,
      outlet: lake.outlet,
      inflow: lake.inflow,
      outflow: lake.inflow - lake.loss,
    });
  }
  for (const sink of sinks) {
    if (sink.dry) {
      dryBasins.push(sink.deepest);
      continue;
    }
    let inflow = 0;
    for (const c of sink.kept) inflow += acc[c]!;
    found.push({
      id: 0,
      cells: sink.kept,
      surface: sink.surface,
      endorheic: true,
      outlet: -1,
      inflow,
      outflow: 0,
    });
  }
  found.sort((a, b) => a.cells[0]! - b.cells[0]!);

  const lakeOf = new Int32Array(n).fill(-1);
  const discharge = new Float32Array(n);
  for (let c = 0; c < n; c++) discharge[c] = isSea[c] === 1 ? 0 : acc[c]!;
  for (let i = 0; i < found.length; i++) {
    const lake = found[i]!;
    lake.id = i;
    for (const c of lake.cells) {
      lakeOf[c] = i;
      discharge[c] = lake.inflow;
    }
  }
  return {
    downhill,
    discharge,
    lakeOf,
    lakes: found,
    dryBasins: Int32Array.from(dryBasins).sort(),
    ...stats,
  };
}
