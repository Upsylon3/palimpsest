import { useEffect, useRef } from "react";
import {
  fitCamera,
  panBy,
  screenToWorld,
  worldToScreen,
  zoomAt,
  zoomLimits,
  type Camera,
  type Viewport,
} from "./camera.js";
import {
  TILE_SIZE,
  TileCache,
  cacheCapacityFor,
  tileSizeKm,
  visibleTiles,
  type TileKey,
} from "./tiles.js";

export interface MapViewProps {
  world: { width: number; height: number };
  /** Paints one tile into a TILE_SIZE x TILE_SIZE canvas. */
  drawTile: (ctx: CanvasRenderingContext2D, key: TileKey) => void;
  /** The pointer's position in km, or NaN twice when it leaves. */
  onHover?: (x: number, y: number) => void;
  onCameraChange?: (c: Camera) => void;
}

/**
 * The cache holds at least 192 tiles, about 48 MB at 256 KB each (256 x 256 x 4 bytes), and
 * grows to 1.5 x the visible tiles. Large high-dpr screens can reach a few hundred tiles.
 */
const INITIAL_CAPACITY = 192;
/** Time spent rendering tiles in one animation frame. */
const FRAME_BUDGET_MS = 8;
const PAPER = "#f3ecd8";

function cssVar(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

export function MapView({ world, drawTile, onHover, onCameraChange }: MapViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const props = useRef({ drawTile, onHover, onCameraChange });
  props.current = { drawTile, onHover, onCameraChange };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const cache = new TileCache<HTMLCanvasElement>(INITIAL_CAPACITY);
    let vp: Viewport = { widthCss: 0, heightCss: 0, dpr: 1 };
    let camera: Camera | null = null;
    let raf = 0;
    let disposed = false;
    let lastDraw = props.current.drawTile;
    let mediaQuery: MediaQueryList | null = null;
    const paper = cssVar("--parchment", PAPER);

    const schedule = (): void => {
      if (raf || disposed) return;
      raf = requestAnimationFrame(frame);
    };

    // The pointer's last position in the canvas, so the hover follows a camera that moves under it.
    let pointer: { x: number; y: number } | null = null;
    const reportHover = (): void => {
      if (!camera || !pointer) return;
      const w = screenToWorld(camera, vp, pointer.x, pointer.y);
      props.current.onHover?.(w.x, w.y);
    };

    const setCamera = (next: Camera): void => {
      camera = next;
      props.current.onCameraChange?.(next);
      reportHover();
      schedule();
    };

    const renderTile = (key: TileKey): HTMLCanvasElement => {
      const tile = document.createElement("canvas");
      tile.width = TILE_SIZE;
      tile.height = TILE_SIZE;
      const tctx = tile.getContext("2d");
      if (tctx) props.current.drawTile(tctx, key);
      cache.set(key, tile);
      return tile;
    };

    /** Draws a tile's area from the nearest cached coarser tile, if there is one. */
    const drawFromAncestor = (key: TileKey, x: number, y: number, w: number, h: number): void => {
      for (let k = 1; k <= key.z; k++) {
        const parent = cache.get({ z: key.z - k, tx: key.tx >> k, ty: key.ty >> k });
        if (!parent) continue;
        const part = TILE_SIZE / 2 ** k;
        const sx = (key.tx & (2 ** k - 1)) * part;
        const sy = (key.ty & (2 ** k - 1)) * part;
        ctx.drawImage(parent, sx, sy, part, part, x, y, w, h);
        return;
      }
    };

    function frame(): void {
      raf = 0;
      if (disposed || !camera) return;
      if (props.current.drawTile !== lastDraw) {
        lastDraw = props.current.drawTile;
        cache.clear();
      }
      const { dpr } = vp;
      const c = camera;
      ctx!.setTransform(1, 0, 0, 1, 0, 0);
      ctx!.fillStyle = paper;
      ctx!.fillRect(0, 0, canvas!.width, canvas!.height);

      const tiles = visibleTiles(c, vp, world, true);
      cache.setCapacity(cacheCapacityFor(tiles.length));
      // Render missing tiles, those nearest the centre of the view first, within the budget.
      const missing = tiles.filter((t) => cache.get(t) === undefined);
      if (missing.length > 0) {
        const size = tileSizeKm(missing[0]!.z, world);
        const dist = (t: TileKey): number =>
          Math.hypot((t.tx + 0.5) * size - c.centerX, (t.ty + 0.5) * size - c.centerY);
        missing.sort((a, b) => dist(a) - dist(b));
        const start = performance.now();
        for (const t of missing) {
          renderTile(t);
          if (performance.now() - start >= FRAME_BUDGET_MS) break;
        }
      }

      let pending = false;
      for (const key of tiles) {
        const size = tileSizeKm(key.z, world);
        const a = worldToScreen(c, vp, key.tx * size, key.ty * size);
        const b = worldToScreen(c, vp, (key.tx + 1) * size, (key.ty + 1) * size);
        // Rounded outwards to whole device pixels, so neighbouring tiles leave no seam.
        const x0 = Math.floor(a.sx * dpr);
        const y0 = Math.floor(a.sy * dpr);
        const x1 = Math.ceil(b.sx * dpr);
        const y1 = Math.ceil(b.sy * dpr);
        const tile = cache.get(key);
        if (tile) ctx!.drawImage(tile, x0, y0, x1 - x0, y1 - y0);
        else {
          pending = true;
          drawFromAncestor(key, x0, y0, x1 - x0, y1 - y0);
        }
      }
      // Only keep going while tiles are still missing; an idle map runs no loop.
      if (pending) schedule();
    }

    const measure = (): void => {
      const dpr = window.devicePixelRatio || 1;
      const widthCss = canvas.clientWidth;
      const heightCss = canvas.clientHeight;
      if (widthCss === 0 || heightCss === 0) return;
      canvas.width = Math.round(widthCss * dpr);
      canvas.height = Math.round(heightCss * dpr);
      const dprChanged = dpr !== vp.dpr;
      vp = { widthCss, heightCss, dpr };
      if (dprChanged) cache.clear();
      if (!camera) camera = fitCamera(world, vp);
      else {
        const lim = zoomLimits(world, vp);
        camera = { ...camera, scale: Math.min(lim.max, Math.max(lim.min, camera.scale)) };
      }
      props.current.onCameraChange?.(camera);
      watchDpr();
      schedule();
    };

    // A window moved to another screen, or browser zoom, changes the dpr without a resize.
    function watchDpr(): void {
      mediaQuery?.removeEventListener("change", measure);
      mediaQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      mediaQuery.addEventListener("change", measure, { once: true });
    }

    const observer = new ResizeObserver(measure);
    observer.observe(canvas);

    // Pointer: drag to pan, hover to report km.
    let drag: { id: number; x: number; y: number } | null = null;
    const local = (e: { clientX: number; clientY: number }): { x: number; y: number } => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onPointerDown = (e: PointerEvent): void => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      canvas.style.cursor = "grabbing";
    };
    const onPointerMove = (e: PointerEvent): void => {
      if (!camera) return;
      pointer = local(e);
      if (drag && drag.id === e.pointerId) {
        const next = panBy(camera, e.clientX - drag.x, e.clientY - drag.y, world);
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        setCamera(next);
      } else reportHover();
    };
    const endDrag = (e: PointerEvent): void => {
      if (drag && drag.id === e.pointerId) {
        drag = null;
        canvas.style.cursor = "";
      }
    };
    const onPointerLeave = (): void => {
      pointer = null;
      props.current.onHover?.(NaN, NaN);
    };

    const zoomBy = (sx: number, sy: number, factor: number): void => {
      if (!camera) return;
      const next = zoomAt(camera, vp, sx, sy, factor, zoomLimits(world, vp));
      setCamera(panBy(next, 0, 0, world));
    };
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vp.heightCss : 1;
      const p = local(e);
      zoomBy(p.x, p.y, 1.0015 ** -(e.deltaY * unit));
    };
    const onDoubleClick = (e: MouseEvent): void => {
      const p = local(e);
      zoomBy(p.x, p.y, 2);
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!camera || e.ctrlKey || e.metaKey || e.altKey) return;
      const step = 0.1;
      switch (e.key) {
        case "+":
        case "=":
          zoomBy(vp.widthCss / 2, vp.heightCss / 2, 1.5);
          break;
        case "-":
        case "_":
          zoomBy(vp.widthCss / 2, vp.heightCss / 2, 1 / 1.5);
          break;
        case "ArrowLeft":
          setCamera(panBy(camera, vp.widthCss * step, 0, world));
          break;
        case "ArrowRight":
          setCamera(panBy(camera, -vp.widthCss * step, 0, world));
          break;
        case "ArrowUp":
          setCamera(panBy(camera, 0, vp.heightCss * step, world));
          break;
        case "ArrowDown":
          setCamera(panBy(camera, 0, -vp.heightCss * step, world));
          break;
        default:
          return;
      }
      e.preventDefault();
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("dblclick", onDoubleClick);
    canvas.addEventListener("keydown", onKeyDown);
    measure();

    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
      mediaQuery?.removeEventListener("change", measure);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", endDrag);
      canvas.removeEventListener("pointercancel", endDrag);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("dblclick", onDoubleClick);
      canvas.removeEventListener("keydown", onKeyDown);
      cache.clear();
    };
  }, [world]);

  return (
    <canvas
      ref={canvasRef}
      className="map-canvas"
      tabIndex={0}
      aria-label="Map of the world. Drag to pan, scroll to zoom, or use the arrow keys and plus and minus."
    />
  );
}
