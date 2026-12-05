import type { MeshData } from "@palimpsest/core";
import { baseScale, tileSizeKm, type TileKey } from "./tiles.js";

const LAND = "#efe4c6";
const WATER = "#c9d3d6";

/**
 * A placeholder tile painter: water over the map, land cells filled from their polygons.
 * It stands in until the atlas renderer exists. Cells whose bounding box misses the tile are
 * skipped, using boxes computed once.
 */
export function createStubDrawTile(
  mesh: MeshData,
  isLand: Uint8Array,
): (ctx: CanvasRenderingContext2D, key: TileKey) => void {
  const n = mesh.cellCount;
  const minX = new Float64Array(n);
  const minY = new Float64Array(n);
  const maxX = new Float64Array(n);
  const maxY = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let j = mesh.polygonStart[i]!; j < mesh.polygonStart[i + 1]!; j++) {
      const x = mesh.polygonX[j]!;
      const y = mesh.polygonY[j]!;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    minX[i] = x0;
    minY[i] = y0;
    maxX[i] = x1;
    maxY[i] = y1;
  }
  const world = { width: mesh.width, height: mesh.height };

  return (ctx, key) => {
    const size = tileSizeKm(key.z, world);
    const left = key.tx * size;
    const top = key.ty * size;
    const px = baseScale(world) * 2 ** key.z; // device px per km at this level
    // A little margin so strokes at the tile edge do not leave seams.
    const margin = 1 / px;
    ctx.save();
    ctx.setTransform(px, 0, 0, px, -left * px, -top * px);
    ctx.fillStyle = WATER;
    ctx.fillRect(0, 0, mesh.width, mesh.height);
    ctx.fillStyle = LAND;
    ctx.strokeStyle = LAND;
    ctx.lineWidth = 0.75 / px;
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      if (!isLand[i]) continue;
      if (
        maxX[i]! < left - margin ||
        minX[i]! > left + size + margin ||
        maxY[i]! < top - margin ||
        minY[i]! > top + size + margin
      )
        continue;
      const a = mesh.polygonStart[i]!;
      const b = mesh.polygonStart[i + 1]!;
      ctx.moveTo(mesh.polygonX[a]!, mesh.polygonY[a]!);
      for (let j = a + 1; j < b; j++) ctx.lineTo(mesh.polygonX[j]!, mesh.polygonY[j]!);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
}
