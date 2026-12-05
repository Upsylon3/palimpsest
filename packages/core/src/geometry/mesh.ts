/**
 * The cell mesh every later step works on. Steps use only this interface (never
 * raw rectangle assumptions), so a spherical mesh can replace the flat one later.
 * Units: km and km².
 */
export interface MeshData {
  kind: "flat";
  width: number;
  height: number;
  cellCount: number;
  /** Site coordinates, km. */
  x: Float64Array;
  y: Float64Array;
  /** Cell area, km². */
  area: Float64Array;
  /** CSR adjacency: the neighbours of cell `i` are `neighborList[neighborStart[i] .. neighborStart[i + 1])`. */
  neighborStart: Int32Array;
  neighborList: Int32Array;
  /** CSR polygons: the vertices of cell `i` are `polygonX/Y[polygonStart[i] .. polygonStart[i + 1])`. */
  polygonStart: Int32Array;
  /** Clipped Voronoi polygons, counter-clockwise (positive shoelace area), no repeated closing vertex. */
  polygonX: Float64Array;
  polygonY: Float64Array;
  /** 1 when the cell's polygon touches the map boundary. */
  isMapEdge: Uint8Array;
}

export interface Mesh extends MeshData {
  /** Distance between two sites, km. */
  distance(a: number, b: number): number;
  /** Nearest site to a point; -1 outside [0, width] × [0, height] or for NaN. */
  cellAt(x: number, y: number): number;
}
