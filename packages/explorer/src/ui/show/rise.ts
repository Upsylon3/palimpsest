import { INK, LAND, LAND_MOTTLE } from "../../map/atlas/palette.js";
import { shadeOf, type HeightGrid } from "../../map/atlas/relief.js";
import type { WorldSize } from "../../map/camera.js";
import { layer, type Place } from "./place.js";

/** Samples across the map: the rising land is soft, and drawn from few of them it stays quick. */
const COLUMNS = 512;
/** The water begins this high, metres, or at this share of the highest peak. */
const HIGHEST_WATER = 2400;
const PEAKS = 0.75;
/** Metres over which the shore is wet, and down to which the shallows darken the water. */
const SHORE = 80;
const SHALLOWS = 700;
const SHALLOWS_ALPHA = 0.3;

const [INK_R, INK_G, INK_B] = INK.match(/\d+/g)!.map(Number) as [number, number, number];

/** Heights in metres and the colours of dry land there, sample by sample. */
interface Relief {
  metres: Float32Array;
  colours: Uint8ClampedArray;
}

/** The heights on `COLUMNS` samples across the map, straight between the grid's four around each. */
function resample(grid: HeightGrid, size: WorldSize, rows: number): Float32Array {
  const { width, step, metres } = grid;
  const out = new Float32Array(COLUMNS * rows);
  for (let j = 0; j < rows; j++) {
    // Sample (i, j) of the grid lies at ((i - 2) * step, (j - 2) * step).
    const v = (((j + 0.5) / rows) * size.height) / step + 2;
    const y = Math.floor(v);
    for (let i = 0; i < COLUMNS; i++) {
      const u = (((i + 0.5) / COLUMNS) * size.width) / step + 2;
      const x = Math.floor(u);
      const at = y * width + x;
      const above = metres[at]! + (metres[at + 1]! - metres[at]!) * (u - x);
      const below = metres[at + width]! + (metres[at + width + 1]! - metres[at + width]!) * (u - x);
      out[j * COLUMNS + i] = above + (below - above) * (v - y);
    }
  }
  return out;
}

/** The land coming out of the sea: the water goes down over its heights, and they wear down. */
export class Rise {
  private readonly rows: number;
  private readonly raster: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly rough: Relief;
  private readonly water: number;
  private worn: Relief | null = null;

  constructor(
    heights: HeightGrid,
    private readonly place: Place,
    private readonly paper: CanvasPattern,
  ) {
    const { width, height } = place.size;
    this.rows = Math.round((COLUMNS * height) / width);
    this.raster = layer(COLUMNS, this.rows, { willReadFrequently: true });
    this.image = this.raster.createImageData(COLUMNS, this.rows);
    this.rough = this.relief(heights);
    const peak = this.rough.metres.reduce((a, b) => Math.max(a, b), SHORE);
    this.water = Math.min(HIGHEST_WATER, PEAKS * peak);
  }

  /** The heights once the rain has worn them down. */
  wear(heights: HeightGrid): void {
    this.worn = this.relief(heights);
  }

  private relief(heights: HeightGrid): Relief {
    const { size, scale, basePx } = this.place;
    const { rows, raster } = this;
    const km = size.width / COLUMNS;
    raster.fillStyle = LAND;
    raster.fillRect(0, 0, COLUMNS, rows);
    raster.globalAlpha = LAND_MOTTLE;
    this.paper.setTransform(new DOMMatrix().scale(basePx / (km * scale)));
    raster.fillStyle = this.paper;
    raster.fillRect(0, 0, COLUMNS, rows);
    raster.globalAlpha = 1;
    const shade = layer(COLUMNS, rows);
    const pixels = shadeOf(heights, 0, 0, km, COLUMNS, rows);
    shade.putImageData(new ImageData(pixels, COLUMNS, rows), 0, 0);
    raster.drawImage(shade.canvas, 0, 0);
    const colours = raster.getImageData(0, 0, COLUMNS, rows).data;
    return { metres: resample(heights, size, rows), colours };
  }

  /** Draws the land over the sea: `risen` and `worn` go from 0 to 1. */
  draw(ctx: CanvasRenderingContext2D, risen: number, worn: number): void {
    const { size, scale, left, top } = this.place;
    const { data } = this.image;
    const now = this.rough;
    const later = this.worn ?? now;
    const level = this.water * (1 - risen) ** 2;
    const shallows = SHALLOWS_ALPHA * (1 - risen);
    for (let i = 0, p = 0; p < data.length; i++, p += 4) {
      const z = now.metres[i]! + (later.metres[i]! - now.metres[i]!) * worn - level;
      const dry = Math.min(1, Math.max(0, z / SHORE + 0.5));
      const wet = (1 - dry) * shallows * Math.max(0, 1 + z / SHALLOWS);
      const alpha = dry + wet;
      data[p + 3] = 255 * alpha;
      if (alpha === 0) continue;
      const land = dry / alpha;
      const sea = wet / alpha;
      const [r, g, b] = [now.colours[p]!, now.colours[p + 1]!, now.colours[p + 2]!];
      data[p] = (r + (later.colours[p]! - r) * worn) * land + INK_R * sea;
      data[p + 1] = (g + (later.colours[p + 1]! - g) * worn) * land + INK_G * sea;
      data[p + 2] = (b + (later.colours[p + 2]! - b) * worn) * land + INK_B * sea;
    }
    this.raster.putImageData(this.image, 0, 0);
    ctx.drawImage(this.raster.canvas, left, top, size.width * scale, size.height * scale);
  }
}
