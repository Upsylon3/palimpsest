/** A canvas the page or a worker can draw into: an element in the page, an OffscreenCanvas in a worker. */
export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

/** A blank canvas of the given size, in the page or in a worker (which has no `document`). */
export function makeCanvas(width: number, height: number): AnyCanvas {
  if (typeof document === "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * The canvas's 2D context, typed as the page's: the drawing code uses only what an
 * OffscreenCanvas context has too.
 */
export function context2d(canvas: AnyCanvas): CanvasRenderingContext2D | null {
  return canvas.getContext("2d") as CanvasRenderingContext2D | null;
}
