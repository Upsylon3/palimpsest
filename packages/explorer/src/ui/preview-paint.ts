import type { PreviewRaster } from "../worker/protocol.js";

type Rgb = readonly [number, number, number];

const SEA_SHALLOW: Rgb = [224, 212, 182];
const SEA_DEEP: Rgb = [203, 189, 154];
const LAND_LOW: Rgb = [239, 228, 198];
const LAND_MID: Rgb = [196, 166, 116];
const LAND_HIGH: Rgb = [112, 82, 52];

const lerp = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

/** Parchment and ink tones: sea a pale wash that deepens slightly, land graded sepia by height. */
export function elevationColor(metres: number): Rgb {
  if (metres < 0) return lerp(SEA_SHALLOW, SEA_DEEP, clamp01(-metres / 4000));
  const t = clamp01(metres / 4000);
  return t < 0.4 ? lerp(LAND_LOW, LAND_MID, t / 0.4) : lerp(LAND_MID, LAND_HIGH, (t - 0.4) / 0.6);
}

/** Paints a preview raster onto a canvas sized to it. */
export function paintPreview(canvas: HTMLCanvasElement, preview: PreviewRaster): void {
  canvas.width = preview.width;
  canvas.height = preview.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const image = ctx.createImageData(preview.width, preview.height);
  const px = image.data;
  for (let i = 0; i < preview.elevation.length; i++) {
    const [r, g, b] = elevationColor(preview.elevation[i]!);
    px[i * 4] = r;
    px[i * 4 + 1] = g;
    px[i * 4 + 2] = b;
    px[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}
