import { meshFromData, type MeshData } from "@palimpsest/core";
import type { PreviewRaster } from "./protocol.js";

/** Width of the preview raster in pixels; its height follows the map's aspect ratio. */
export const PREVIEW_WIDTH = 480;

/** For each pixel centre of the raster, the cell it falls in. Built once per world. */
export interface PreviewLookup {
  width: number;
  height: number;
  cells: Int32Array;
}

export function buildPreviewLookup(meshData: MeshData): PreviewLookup {
  const mesh = meshFromData(meshData);
  const width = PREVIEW_WIDTH;
  const height = Math.max(1, Math.round((width * mesh.height) / mesh.width));
  const cells = new Int32Array(width * height);
  for (let py = 0; py < height; py++) {
    const y = ((py + 0.5) / height) * mesh.height;
    for (let px = 0; px < width; px++) {
      cells[py * width + px] = mesh.cellAt(((px + 0.5) / width) * mesh.width, y);
    }
  }
  return { width, height, cells };
}

/** Elevation per pixel, in a new array the caller may transfer. */
export function samplePreview(lookup: PreviewLookup, elevation: Float32Array): PreviewRaster {
  const out = new Float32Array(lookup.cells.length);
  for (let i = 0; i < out.length; i++) {
    const cell = lookup.cells[i]!;
    out[i] = cell < 0 ? 0 : elevation[cell]!;
  }
  return { width: lookup.width, height: lookup.height, elevation: out };
}
