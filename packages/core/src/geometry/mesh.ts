/**
 * The cells every later step works on: of a flat map, or of a round planet. Whoever wants to know
 * where a cell lies, how far apart two are or which way one lies from the other asks `place.ts`,
 * which knows both kinds. Units: km and km².
 */
interface CellData {
  cellCount: number;
  /** Cell area, km². */
  area: Float64Array;
  /** CSR adjacency: the neighbours of cell `i` are `neighborList[neighborStart[i] .. neighborStart[i + 1])`. */
  neighborStart: Int32Array;
  neighborList: Int32Array;
}

/** Cells of a rectangle. North is up: y = 0 is the north edge. */
export interface FlatMeshData extends CellData {
  kind: "flat";
  width: number;
  height: number;
  /** Site coordinates, km. */
  x: Float64Array;
  y: Float64Array;
  /** CSR polygons: the vertices of cell `i` are `polygonX/Y[polygonStart[i] .. polygonStart[i + 1])`. */
  polygonStart: Int32Array;
  /** Clipped Voronoi polygons, counter-clockwise (positive shoelace area), no repeated closing vertex. */
  polygonX: Float64Array;
  polygonY: Float64Array;
  /** 1 when the cell's polygon touches the map boundary. */
  isMapEdge: Uint8Array;
  /** On a sheet cut out of a planet, where the cells at sea are larger: the usual area of one of land, km². */
  landCellKm2?: number;
}

/**
 * Cells of a sphere of `radius` km. It has no x, y, width or edge, so the type checker finds
 * whoever asks for them.
 */
export interface RoundMeshData extends CellData {
  kind: "round";
  radius: number;
  /** Sites, km from the middle of the planet; z points north. */
  spaceX: Float64Array;
  spaceY: Float64Array;
  spaceZ: Float64Array;
  /** The corner between neighbour `k` of `neighborList` and the next one, counter-clockwise seen from outside. */
  corner: Int32Array;
  cornerX: Float32Array;
  cornerY: Float32Array;
  cornerZ: Float32Array;
}

export type MeshData = FlatMeshData | RoundMeshData;

export interface FlatMesh extends FlatMeshData {
  /** Distance between two sites, km. */
  distance(a: number, b: number): number;
  /** Nearest site to a point; -1 outside [0, width] × [0, height] or for NaN. */
  cellAt(x: number, y: number): number;
}

export interface RoundMesh extends RoundMeshData {
  /** Distance between two sites over the ground, km. */
  distance(a: number, b: number): number;
  /** Nearest site to a place; quick when `hint` lies near. */
  cellAt(place: { x: number; y: number; z: number }, hint?: number): number;
}

export type Mesh = FlatMesh | RoundMesh;
