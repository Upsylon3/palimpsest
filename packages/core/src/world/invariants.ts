import { classifyBiome, isWet, Biome } from "../biomes/biomes";
import { meshFromData } from "../geometry/flat-mesh";
import { onEdge } from "../geometry/place";
import { knownWorld } from "../terrain/known-world";
import { isRound } from "./settings";
import type { InvariantViolation, World } from "./types";

/** Tolerance on the land share of the known world, and of a planet. */
const LAND_FRACTION_TOLERANCE = { flat: 0.015, round: 0.02 };
/** Filled depressions that are not lakes are at most this deep (the lake depth threshold), m. */
const MAX_FILLED_DEPTH = 5.01;
/** °C. On a planet high mountains stand at the poles, too. */
const TEMPERATURE_RANGE = { flat: [-45, 32], round: [-80, 32] } as const;
const PRECIPITATION_RANGE: readonly [number, number] = [0, 4500];
/** Most violations listed per code, so a broken world does not produce millions. */
const MAX_PER_CODE = 20;

/**
 * Checks the properties every generated geography must have, and a sheet cut out of one. An empty
 * result means the world is consistent; each violation names a code, a message and, where it
 * applies, a cell.
 */
export function checkGeographyInvariants(world: World): InvariantViolation[] {
  const out: InvariantViolation[] = [];
  const counts = new Map<string, number>();
  const add = (code: string, message: string, cell?: number): void => {
    const seen = counts.get(code) ?? 0;
    counts.set(code, seen + 1);
    if (seen >= MAX_PER_CODE) return;
    out.push(cell === undefined ? { code, message } : { code, message, cell });
  };

  const g = world.geography;
  const s = world.settings;
  const mesh = meshFromData(g.mesh);
  const n = mesh.cellCount;
  const { elevation, temperature, precipitation, latitude } = g;
  const { downhill, discharge, lakeOf, lakes, rivers, dryBasins } = g.hydrology;
  const isSea = (c: number): boolean => elevation[c]! < 0;
  const isLake = (c: number): boolean => lakeOf[c]! >= 0;
  const kind = isRound(s.size) ? "round" : "flat";
  /** A sheet: flat, with the climates of a planet. */
  const isSheet = kind !== mesh.kind;

  // nan
  for (const [name, field] of [
    ["elevation", elevation],
    ["temperature", temperature],
    ["precipitation", precipitation],
    ["discharge", discharge],
    ["latitude", latitude],
  ] as const) {
    for (let c = 0; c < n; c++) {
      if (!Number.isFinite(field[c]!)) add("nan", `${name} is not finite at cell ${c}`, c);
    }
  }

  // edge-not-water
  for (let c = 0; c < n; c++) {
    if (onEdge(mesh, c) && (!isSea(c) || isLake(c))) {
      add("edge-not-water", `map-edge cell ${c} is not sea`, c);
    }
  }

  // land-fraction: how much of a sheet is land is up to its frame
  let landArea = 0;
  for (let c = 0; c < n; c++) if (elevation[c]! >= 0) landArea += mesh.area[c]!;
  const share = landArea / knownWorld(mesh, s).area;
  const tolerance = LAND_FRACTION_TOLERANCE[kind];
  if (!isSheet && Math.abs(share - s.landFraction) > tolerance) {
    add(
      "land-fraction",
      `land covers ${share.toFixed(4)} of the known world, wanted ${s.landFraction.toFixed(4)} ± ${tolerance}`,
    );
  }

  // drainage-cycle: 0 unseen, 1 on the current path, 2 known to end
  const state = new Uint8Array(n);
  const path: number[] = [];
  for (let start = 0; start < n; start++) {
    if (state[start] !== 0) continue;
    path.length = 0;
    let c = start;
    let steps = 0;
    while (c >= 0 && state[c] === 0) {
      state[c] = 1;
      path.push(c);
      c = downhill[c]!;
      if (++steps > n) break;
    }
    if (c >= 0 && state[c] === 1) add("drainage-cycle", `drainage from cell ${start} loops`, start);
    for (const p of path) state[p] = 2;
  }

  // not-downhill
  for (let c = 0; c < n; c++) {
    const d = downhill[c]!;
    if (isSea(c) || isLake(c) || d < 0) continue;
    let adjacent = false;
    for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
      if (mesh.neighborList[k] === d) adjacent = true;
    }
    if (!adjacent) add("not-downhill", `cell ${c} drains to ${d}, which is not a neighbour`, c);
    else if (elevation[d]! > elevation[c]! + MAX_FILLED_DEPTH) {
      add("not-downhill", `cell ${c} drains uphill to ${d}`, c);
    }
  }

  // river-broken and river-mouth
  const dry = new Set<number>(dryBasins);
  for (const r of rivers) {
    const cells = r.cells;
    if (cells.length === 0) {
      add("river-broken", `river ${r.id} has no cells`);
      continue;
    }
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]!;
      if (isSea(c) || isLake(c)) add("river-broken", `river ${r.id} runs through water`, c);
      if (i + 1 < cells.length && cells[i + 1] !== downhill[c]) {
        add("river-broken", `river ${r.id} breaks after cell ${c}`, c);
      }
    }
    const last = cells[cells.length - 1]!;
    const d = downhill[last]!;
    let ok: boolean;
    let joinsOk = r.joins === -1;
    switch (r.endsIn) {
      case "sea":
        ok = d >= 0 && isSea(d);
        break;
      case "lake":
        ok = d >= 0 && lakeOf[d]! >= 0;
        break;
      case "river": {
        const other = r.joins >= 0 && r.joins < rivers.length ? rivers[r.joins]! : undefined;
        ok = other !== undefined && r.joins !== r.id && other.cells.includes(last);
        // Of a river that comes back to a sheet the other can hold no more than what is below it.
        ok = ok && (isSheet || other!.cells[0] !== last);
        joinsOk = ok;
        break;
      }
      case "basin":
        ok = dry.has(last);
        break;
    }
    if (!ok || !joinsOk) {
      add(
        "river-mouth",
        `river ${r.id} ends in "${r.endsIn}" but its last cell ${last} does not`,
        last,
      );
    }
  }

  // lake-surface
  for (const lake of lakes) {
    const own = new Set<number>(lake.cells);
    for (const c of lake.cells) {
      if (elevation[c]! > lake.surface + 1e-3) {
        add("lake-surface", `lake ${lake.id} cell ${c} lies above its surface`, c);
      }
    }
    if (!lake.endorheic) {
      const o = lake.outlet;
      let touches = false;
      if (o >= 0 && o < n) {
        for (let k = mesh.neighborStart[o]!; k < mesh.neighborStart[o + 1]!; k++) {
          if (own.has(mesh.neighborList[k]!)) touches = true;
        }
      }
      if (o < 0 || own.has(o) || !touches) {
        add("lake-surface", `lake ${lake.id} has an invalid outlet ${o}`);
      }
    }
  }

  // temperature-range and precipitation-range
  const [coldest, hottest] = TEMPERATURE_RANGE[kind];
  for (let c = 0; c < n; c++) {
    const t = temperature[c]!;
    if (t < coldest || t > hottest) {
      add("temperature-range", `temperature ${t} at cell ${c} is out of range`, c);
    }
    const p = precipitation[c]!;
    if (p < PRECIPITATION_RANGE[0] || p > PRECIPITATION_RANGE[1]) {
      add("precipitation-range", `precipitation ${p} at cell ${c} is out of range`, c);
    }
  }

  // biome-mismatch
  for (let c = 0; c < n; c++) {
    const b = g.biome[c]!;
    let want: number;
    if (isSea(c)) want = Biome.Ocean;
    else if (isLake(c)) want = Biome.Lake;
    else {
      // Steps are a little longer on a sheet than on its planet, so there no slope is measured again.
      const wet = isSheet
        ? b === Biome.Wetland
        : isWet(mesh, elevation, precipitation, g.hydrology, c);
      want = classifyBiome(temperature[c]!, precipitation[c]!, elevation[c]!, wet, kind);
    }
    if (b !== want) add("biome-mismatch", `cell ${c} has biome ${b}, expected ${want}`, c);
  }

  return out;
}
