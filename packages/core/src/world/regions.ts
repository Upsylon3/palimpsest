import type { Mesh } from "../geometry/mesh";
import { openOcean, surfaceKm2 } from "../geometry/place";
import type { Lake } from "../hydrology/lakes";
import { divideOcean } from "./oceans";

export interface Landmass {
  id: number;
  /** Counted cells only: lake cells are excluded. */
  cellCount: number;
  areaKm2: number;
  kind: "continent" | "island" | "islet";
}

export interface WaterBody {
  id: number;
  /** An ocean touches the map edge, or is a part of a planet's open sea; a sea is enclosed. */
  kind: "ocean" | "sea" | "lake";
  areaKm2: number;
}

/** Smallest landmass area for a continent on a map, km², and on a planet, as a share of all of it. */
const CONTINENT_MIN_KM2 = 500_000;
const CONTINENT_MIN_SHARE = 0.001;
/** Smallest landmass area for an island, km²; smaller ones are islets. */
const ISLAND_MIN_KM2 = 1_000;

function kindOf(mesh: Mesh, areaKm2: number): Landmass["kind"] {
  const least = mesh.kind === "flat" ? CONTINENT_MIN_KM2 : CONTINENT_MIN_SHARE * surfaceKm2(mesh);
  if (areaKm2 >= least) return "continent";
  if (areaKm2 >= ISLAND_MIN_KM2) return "island";
  return "islet";
}

function checkLength(name: string, field: ArrayLike<number>, n: number): void {
  if (field.length !== n) throw new RangeError(`${name} has length ${field.length}, expected ${n}`);
}

/**
 * Labels the connected components of the cells flagged in `member` (connected through the mesh
 * adjacency: cells that share a Voronoi edge). Iterative BFS, so no recursion depth limit. Unflagged cells get -1.
 */
function labelComponents(mesh: Mesh, member: Uint8Array): { label: Int32Array; count: number } {
  const n = mesh.cellCount;
  const label = new Int32Array(n).fill(-1);
  const queue = new Int32Array(n);
  let count = 0;
  for (let start = 0; start < n; start++) {
    if (member[start] === 0 || label[start] !== -1) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    label[start] = count;
    while (head < tail) {
      const c = queue[head++]!;
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        const nb = mesh.neighborList[k]!;
        if (member[nb] === 1 && label[nb] === -1) {
          label[nb] = count;
          queue[tail++] = nb;
        }
      }
    }
    count++;
  }
  return { label, count };
}

/**
 * Landmasses: connected components of non-sea cells. Lake cells join the connectivity, so a lake
 * never splits a landmass, but they belong to no landmass (landmassOf -1) and are not counted.
 * A component made only of lake cells gives no landmass. Ids follow the lowest counted cell index.
 */
export function findLandmasses(
  mesh: Mesh,
  isSea: Uint8Array,
  lakeOf: Int32Array,
): { landmassOf: Int32Array; landmasses: Landmass[] } {
  const n = mesh.cellCount;
  checkLength("isSea", isSea, n);
  checkLength("lakeOf", lakeOf, n);

  const land = new Uint8Array(n);
  for (let c = 0; c < n; c++) land[c] = isSea[c] === 0 ? 1 : 0;
  const { label, count } = labelComponents(mesh, land);

  const counted = new Int32Array(count);
  const countedArea = new Float64Array(count);
  for (let c = 0; c < n; c++) {
    if (land[c] === 1 && lakeOf[c]! < 0) {
      counted[label[c]!]! += 1;
      countedArea[label[c]!]! += mesh.area[c]!;
    }
  }

  const landmassOf = new Int32Array(n).fill(-1);
  const idOfComponent = new Int32Array(count).fill(-1);
  const landmasses: Landmass[] = [];
  // Ascending scan: the first counted cell met in a component is its lowest.
  for (let c = 0; c < n; c++) {
    if (land[c] === 0 || lakeOf[c]! >= 0) continue;
    const comp = label[c]!;
    if (idOfComponent[comp] === -1) {
      idOfComponent[comp] = landmasses.length;
      const areaKm2 = countedArea[comp]!;
      landmasses.push({
        id: landmasses.length,
        cellCount: counted[comp]!,
        areaKm2,
        kind: kindOf(mesh, areaKm2),
      });
    }
    landmassOf[c] = idOfComponent[comp]!;
  }
  return { landmassOf, landmasses };
}

/**
 * Water bodies: each connected component of sea cells is an ocean if any of its cells touches
 * the map edge, otherwise a sea. On a planet the open sea is divided into several oceans, in the
 * straits between the continents among its `lands`. Each lake is one lake body covering its cells.
 * Oceans, seas and lakes share one id sequence, ordered by each body's lowest cell index. Lake
 * cells take their lake's body even when flagged as sea.
 */
export function findWaterBodies(
  mesh: Mesh,
  isSea: Uint8Array,
  lakes: Lake[],
  lands: { landmassOf: ArrayLike<number>; landmasses: Landmass[] } = {
    landmassOf: [],
    landmasses: [],
  },
): { waterBodyOf: Int32Array; waterBodies: WaterBody[] } {
  const n = mesh.cellCount;
  checkLength("isSea", isSea, n);

  const lakeIndexOf = new Int32Array(n).fill(-1);
  const lakeArea = new Float64Array(lakes.length);
  for (let i = 0; i < lakes.length; i++) {
    const lake = lakes[i]!;
    if (lake.cells.length === 0) throw new RangeError(`lake ${lake.id} has no cells`);
    for (const c of lake.cells) {
      if (!Number.isInteger(c) || c < 0 || c >= n) {
        throw new RangeError(`lake ${lake.id} has cell ${c}, outside [0, ${n})`);
      }
      if (lakeIndexOf[c]! >= 0) throw new RangeError(`cell ${c} belongs to two lakes`);
      lakeIndexOf[c] = i;
      lakeArea[i] = lakeArea[i]! + mesh.area[c]!;
    }
  }

  const sea = new Uint8Array(n);
  for (let c = 0; c < n; c++) sea[c] = isSea[c] === 1 && lakeIndexOf[c]! < 0 ? 1 : 0;
  const { label, count: components } = labelComponents(mesh, sea);

  const open = openOcean(mesh, sea);
  let count = components;
  if (mesh.kind === "round") {
    const isContinent = Uint8Array.from(lands.landmassOf, (l) =>
      lands.landmasses[l]?.kind === "continent" ? 1 : 0,
    );
    const ocean = divideOcean(mesh, open, isContinent);
    for (let c = 0; c < n; c++) {
      if (ocean[c]! < 0) continue;
      label[c] = components + ocean[c]!;
      count = Math.max(count, label[c]! + 1);
    }
  }
  const isOpen = new Uint8Array(count);
  const seaArea = new Float64Array(count);
  for (let c = 0; c < n; c++) {
    if (sea[c] === 0) continue;
    const comp = label[c]!;
    seaArea[comp] = seaArea[comp]! + mesh.area[c]!;
    if (open[c] === 1) isOpen[comp] = 1;
  }

  const waterBodyOf = new Int32Array(n).fill(-1);
  const waterBodies: WaterBody[] = [];
  const idOfComponent = new Int32Array(count).fill(-1);
  const idOfLake = new Int32Array(lakes.length).fill(-1);
  // Ascending scan: the first cell met in a body is its lowest.
  for (let c = 0; c < n; c++) {
    const lake = lakeIndexOf[c]!;
    if (lake >= 0) {
      if (idOfLake[lake] === -1) {
        idOfLake[lake] = waterBodies.length;
        waterBodies.push({ id: waterBodies.length, kind: "lake", areaKm2: lakeArea[lake]! });
      }
      waterBodyOf[c] = idOfLake[lake]!;
    } else if (sea[c] === 1) {
      const comp = label[c]!;
      if (idOfComponent[comp] === -1) {
        idOfComponent[comp] = waterBodies.length;
        waterBodies.push({
          id: waterBodies.length,
          kind: isOpen[comp] === 1 ? "ocean" : "sea",
          areaKm2: seaArea[comp]!,
        });
      }
      waterBodyOf[c] = idOfComponent[comp]!;
    }
  }
  return { waterBodyOf, waterBodies };
}
