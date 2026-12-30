import type { Viewport } from "./camera.js";

/**
 * Keeps canvases that lie over each other as large as their place on the screen, to the device px,
 * and tells of every change: a window that is resized, moved to another screen or zoomed. Returns
 * what stops it.
 */
export function followSize(
  canvases: readonly [HTMLCanvasElement, ...HTMLCanvasElement[]],
  onSize: (vp: Viewport) => void,
): () => void {
  const [first] = canvases;
  let query: MediaQueryList | null = null;
  const measure = (entry?: ResizeObserverEntry): void => {
    const dpr = window.devicePixelRatio || 1;
    const widthCss = first.clientWidth;
    const heightCss = first.clientHeight;
    if (widthCss === 0 || heightCss === 0) return;
    // The browser's own device-pixel size of the box keeps a canvas pixel-exact at a fractional
    // dpr; without it the size is the CSS size times the dpr. A size that is not within a pixel of
    // that (an emulated dpr can report the CSS size) is not used.
    const box = entry?.devicePixelContentBoxSize?.[0];
    const exact =
      box &&
      Math.abs(box.inlineSize - widthCss * dpr) <= 1 &&
      Math.abs(box.blockSize - heightCss * dpr) <= 1
        ? box
        : undefined;
    // Setting a canvas's size clears it, even to the same size: only a real change is set.
    const width = exact ? exact.inlineSize : Math.round(widthCss * dpr);
    const height = exact ? exact.blockSize : Math.round(heightCss * dpr);
    for (const c of canvases) {
      if (c.width !== width) c.width = width;
      if (c.height !== height) c.height = height;
    }
    watchDpr();
    onSize({ widthCss, heightCss, dpr });
  };
  // A window moved to another screen, or browser zoom, changes the dpr without a resize.
  const onDpr = (): void => measure();
  const watchDpr = (): void => {
    query?.removeEventListener("change", onDpr);
    query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    query.addEventListener("change", onDpr, { once: true });
  };
  const observer = new ResizeObserver((entries) => measure(entries.at(-1)));
  try {
    observer.observe(first, { box: "device-pixel-content-box" });
  } catch {
    observer.observe(first); // an engine without the device-pixel box
  }
  measure();
  return () => {
    observer.disconnect();
    query?.removeEventListener("change", onDpr);
  };
}
