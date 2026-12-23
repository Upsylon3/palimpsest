import { useEffect, useRef } from "react";
import {
  cameraFor,
  fitCamera,
  flightPath,
  panBy,
  pinchCamera,
  screenToWorld,
  worldToScreen,
  zoomAt,
  zoomLimits,
  type Bounds,
  type Camera,
  type Inset,
  type Point,
  type Viewport,
} from "./camera.js";
import { drawLabels, LABEL_FONT_FAMILY, type InRealm } from "./labels/draw-labels.js";
import type { PlacedLabel } from "./labels/place.js";
import {
  TILE_SIZE,
  PINNED_LEVELS,
  TileCache,
  cacheCapacityFor,
  keyOf,
  pinnedTiles,
  tileLevel,
  allSettled,
  nearestFirst,
  pickTile,
  renderTiles,
  retireTiles,
  tileSizeKm,
  visibleTiles,
  type TileKey,
  type TilePick,
  type TileRenderer,
  type TileSource,
} from "./tiles.js";

/** A cached tile: a canvas drawn here, or a bitmap the tile worker drew. */
type Tile = HTMLCanvasElement | ImageBitmap;

/**
 * Where the camera is asked to fly: to a point (km) at the zoom it has, or to a part of the map,
 * which it zooms to fit (null for the whole map). A new key is a new request.
 */
export type Flight = { key: number } & ({ x: number; y: number } | { bounds: Bounds | null });

export interface MapViewProps {
  world: { width: number; height: number };
  /** Paints one tile into a TILE_SIZE x TILE_SIZE canvas, on the main thread. */
  drawTile?: (ctx: CanvasRenderingContext2D, key: TileKey) => void;
  /**
   * Draws the base tiles elsewhere (the tile worker) instead of `drawTile`: the view asks it for
   * the tiles it lacks and draws each as it arrives, so drawing them takes no time here.
   */
  tileSource?: TileSource | null;
  /**
   * Paints one tile of the layer drawn over the base (transparent where there is nothing). A new
   * function means a new state of that layer, such as another year: its tiles are drawn again
   * while the previous ones stay on screen until the new ones are ready. Returning false says the
   * tile came out empty, and it is then kept as one shared blank.
   */
  drawOverlay?: (ctx: CanvasRenderingContext2D, key: TileKey) => void | boolean;
  /**
   * The names to draw at a tile level (and device pixel ratio), over everything, on a canvas of
   * their own sized in CSS px. A new function means another year: the labels are drawn again.
   */
  labels?: (level: number, dpr: number, scale: number) => readonly PlacedLabel[];
  /** The controls on the map, in CSS px of the map: a label that meets one is not drawn. */
  labelExclusions?: () => readonly DOMRectReadOnly[];
  /** Changes when the exclusions do (a panel appears, say), so the labels are drawn again. */
  labelRedrawKey?: unknown;
  /** Whether a point (km) lies in a realm in the year shown: a realm's name slides only within it. */
  labelInRealm?: InRealm;
  /** The pointer's position in km, or NaN twice when it leaves. */
  onHover?: (x: number, y: number) => void;
  /** A click (not the end of a drag or half of a double click) at a point of the map, km. */
  onPick?: (x: number, y: number) => void;
  /** The `Y` key while the map has the focus: type a year. */
  onTypeYear?: () => void;
  /** A digit key `1`–`9` while the map has the focus (the map views are `1` to `6`). */
  onDigit?: (digit: number) => void;
  /**
   * Asks the camera to fly somewhere. `inset` is read when it sets off and gives the CSS px of the
   * map the panels cover, so the place comes to the middle of what is left in view.
   */
  flyTo?: (Flight & { inset?: () => Inset }) | null;
  /** The camera has arrived where `flyTo` asked. */
  onLanded?: () => void;
  /** The reader moves the map: a press, the wheel, a zoom button or a key. It ends a flight. */
  onTakenOver?: () => void;
  /** A frame showed every tile in view in the state asked for (the year, the view). */
  onDrawn?: () => void;
  onCameraChange?: (c: Camera) => void;
  /**
   * Draws what a name in text lights up, over the labels and under the reticle, on the label
   * canvas set to CSS px, every frame.
   */
  drawHighlights?: (
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    vp: Viewport,
    family: string,
  ) => void;
  /** Changes when what is lit does, so the label canvas is drawn again. */
  highlightKey?: unknown;
}

/**
 * The cache holds at least 192 tiles, about 48 MB at 256 KB each (256 x 256 x 4 bytes), and
 * grows to 1.5 x the visible tiles. Large high-dpr screens can reach a few hundred tiles.
 */
const INITIAL_CAPACITY = 192;
/** The factor of one press of a zoom button or of the + and - keys. */
const ZOOM_STEP = 1.5;
/** Time spent rendering tiles in one animation frame. */
const FRAME_BUDGET_MS = 8;
const PAPER = "#f3ecd8";
/** A press that moves farther than this, CSS px, is a drag and not a click. */
const CLICK_SLOP_PX = 5;
/** A click waits this long, ms, for a second click: a double click zooms and picks nothing. */
const DOUBLE_CLICK_MS = 250;
/** How long the camera takes to pan to a page's place, ms (at once when motion is reduced). */
const PAN_MS = 320;
/** How long it takes to fly to a part of the map and zoom to it, ms. */
const FLY_MS = 1200;
/** The keyboard reticle at the middle of the map: a ring of this diameter, CSS px. */
const RETICLE_PX = 14;

const NO_INSET: Inset = { left: 0, top: 0, right: 0, bottom: 0 };

function cssVar(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

export function MapView({
  world,
  drawTile,
  tileSource,
  drawOverlay,
  labels,
  labelExclusions,
  labelRedrawKey,
  labelInRealm,
  onHover,
  onPick,
  onTypeYear,
  onDigit,
  flyTo,
  onLanded,
  onTakenOver,
  onDrawn,
  onCameraChange,
  drawHighlights,
  highlightKey,
}: MapViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelCanvasRef = useRef<HTMLCanvasElement>(null);
  const props = useRef({
    drawTile,
    tileSource,
    drawOverlay,
    labels,
    labelExclusions,
    labelInRealm,
    onHover,
    onPick,
    onTypeYear,
    onDigit,
    flyTo,
    onLanded,
    onTakenOver,
    onDrawn,
    onCameraChange,
    drawHighlights,
  });
  props.current = {
    drawTile,
    tileSource,
    drawOverlay,
    labels,
    labelExclusions,
    labelInRealm,
    onHover,
    onPick,
    onTypeYear,
    onDigit,
    flyTo,
    onLanded,
    onTakenOver,
    onDrawn,
    onCameraChange,
    drawHighlights,
  };
  // Set by the effect: zooms about the centre of the view by a factor.
  const zoomCentre = useRef<(factor: number) => void>(() => {});
  // Set by the effect: flies the camera somewhere, at once when motion is reduced.
  const fly = useRef<(to: Flight, inset?: Inset) => void>(() => {});
  // Set by the effect: asks for a frame, so a new drawing function is picked up while idle.
  const requestFrame = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const labelCanvas = labelCanvasRef.current;
    const labelCtx = labelCanvas?.getContext("2d") ?? null;
    const labelFamily = cssVar("--serif", LABEL_FONT_FAMILY);

    // A bitmap from the worker holds its pixels until closed: the cache closes those it drops.
    const cache = new TileCache<Tile>(INITIAL_CAPACITY, PINNED_LEVELS, (tile) => {
      if (!(tile instanceof HTMLCanvasElement)) tile.close();
    });
    // Tiles whose drawing failed: not retried (and not logged again) until the cache is reset.
    const failed = new Set<string>();
    // The overlay's own tiles, keyed like the base's. When its drawing function changes the tiles
    // move to `previous` and are drawn in place of the new ones until those are ready, so a change
    // of year never shows a blank map. `previous` is emptied once the new tiles are all there.
    const overlayCache = new TileCache<HTMLCanvasElement>(INITIAL_CAPACITY, PINNED_LEVELS);
    const previousOverlay = new TileCache<HTMLCanvasElement>(INITIAL_CAPACITY, PINNED_LEVELS);
    const overlayFailed = new Set<string>();
    let lastOverlay = props.current.drawOverlay;
    let vp: Viewport = { widthCss: 0, heightCss: 0, dpr: 1 };
    let camera: Camera | null = null;
    let raf = 0;
    let disposed = false;
    let lastDraw = props.current.drawTile;
    // The tile source in use, and the list last asked of it (sent again only when it changes).
    let source: TileSource | null = null;
    let lastWant = "";
    let mediaQuery: MediaQueryList | null = null;
    const paper = cssVar("--parchment", PAPER);
    const ink = cssVar("--ink", "rgb(58, 44, 30)");

    const schedule = (): void => {
      if (raf || disposed) return;
      raf = requestAnimationFrame(frame);
    };
    requestFrame.current = schedule;

    // The pointer's last position in the canvas, so the hover follows a camera that moves under it.
    let pointer: { x: number; y: number } | null = null;
    // While the map has the keyboard focus a reticle marks its middle: the hover reports what is
    // under it and Enter picks it. Any use of the pointer hides it.
    let reticle = false;
    const reportHover = (): void => {
      if (!camera) return;
      const at = reticle ? { x: vp.widthCss / 2, y: vp.heightCss / 2 } : pointer;
      if (!at) return;
      const w = screenToWorld(camera, vp, at.x, at.y);
      props.current.onHover?.(w.x, w.y);
    };
    const setReticle = (on: boolean): void => {
      if (on === reticle) return;
      reticle = on;
      canvas.dataset.reticle = on ? "on" : "off";
      if (on || pointer) reportHover();
      else props.current.onHover?.(NaN, NaN);
      schedule();
    };

    const setCamera = (next: Camera): void => {
      camera = next;
      props.current.onCameraChange?.(next);
      reportHover();
      schedule();
    };

    const resetTiles = (): void => {
      cache.clear();
      failed.clear();
      source?.reset();
      lastWant = "";
      overlayCache.clear();
      previousOverlay.clear();
      overlayFailed.clear();
    };

    const tileRenderer: TileRenderer<HTMLCanvasElement> = {
      create: () => {
        const tile = document.createElement("canvas");
        tile.width = TILE_SIZE;
        tile.height = TILE_SIZE;
        return { tile, ctx: tile.getContext("2d") };
      },
      draw: (tctx, key) => props.current.drawTile?.(tctx, key),
      now: () => performance.now(),
      budgetMs: FRAME_BUDGET_MS,
      report: (key, error) => console.error(`Palimpsest: tile ${keyOf(key)} failed to draw`, error),
    };

    // Tiles from the source are cached as they come; a failure is kept like one drawn here.
    const attachSource = (next: TileSource | null): void => {
      if (source) source.onTile = null;
      source = next;
      resetTiles();
      if (!source) return;
      source.onTile = (key, tile, error) => {
        if (tile) cache.set(key, tile);
        else if (!failed.has(keyOf(key))) {
          failed.add(keyOf(key));
          tileRenderer.report(key, error);
        }
        schedule();
      };
    };
    attachSource(props.current.tileSource ?? null);

    // Empty overlay tiles (open sea, unowned land with nothing on it) all share this one canvas.
    const blank = document.createElement("canvas");
    blank.width = TILE_SIZE;
    blank.height = TILE_SIZE;
    const overlayRenderer: TileRenderer<HTMLCanvasElement> = {
      ...tileRenderer,
      draw: (tctx, key) => props.current.drawOverlay?.(tctx, key),
      blank,
      report: (key, error) =>
        console.error(`Palimpsest: overlay tile ${keyOf(key)} failed to draw`, error),
    };

    /** Draws a picked tile (or the part of a coarser one that covers the key's area) into a rectangle. */
    const drawPicked = (
      pick: TilePick<Tile> | null,
      key: TileKey,
      x: number,
      y: number,
      w: number,
      h: number,
    ): void => {
      if (!pick || pick.tile === blank) return;
      const k = pick.up;
      const part = TILE_SIZE / 2 ** k;
      const sx = (key.tx & (2 ** k - 1)) * part;
      const sy = (key.ty & (2 ** k - 1)) * part;
      ctx!.drawImage(pick.tile, sx, sy, part, part, x, y, w, h);
    };

    function frame(): void {
      raf = 0;
      if (disposed || !camera) return;
      const frameStart = performance.now();
      if ((props.current.tileSource ?? null) !== source) {
        lastDraw = props.current.drawTile;
        attachSource(props.current.tileSource ?? null);
      } else if (props.current.drawTile !== lastDraw) {
        lastDraw = props.current.drawTile;
        resetTiles();
      }
      if (props.current.drawOverlay !== lastOverlay) {
        lastOverlay = props.current.drawOverlay;
        // The tiles drawn so far stand in for the new ones; older stand-ins give way to them.
        retireTiles(overlayCache, previousOverlay);
        overlayFailed.clear();
      }
      const { dpr } = vp;
      const c = camera;
      ctx!.setTransform(1, 0, 0, 1, 0, 0);
      ctx!.fillStyle = paper;
      ctx!.fillRect(0, 0, canvas!.width, canvas!.height);

      const tiles = visibleTiles(c, vp, world, true);
      cache.setCapacity(cacheCapacityFor(tiles.length));
      // Render missing tiles, those nearest the centre of the view first, within the budget.
      const isMissing = (t: TileKey): boolean =>
        !failed.has(keyOf(t)) && cache.get(t) === undefined;
      const missing = nearestFirst(tiles.filter(isMissing), world, c.centerX, c.centerY);
      // The pinned coarse levels come after the visible tiles, once, within the same budget.
      const coarse = pinnedTiles();
      if (source) {
        // The worker draws them: ask for what is missing when that changes, and wait for it.
        const wanted = [...missing, ...coarse.filter(isMissing)];
        const list = wanted.map(keyOf).join(" ");
        if (list !== lastWant) {
          lastWant = list;
          source.want(wanted);
        }
      } else renderTiles([...missing, ...coarse], cache, failed, tileRenderer);

      // The overlay is drawn after the base, with what is left of the frame's budget (at least
      // one tile, so it always moves on).
      const hasOverlay = props.current.drawOverlay !== undefined;
      const overlayMissing = (t: TileKey): boolean =>
        hasOverlay && !overlayFailed.has(keyOf(t)) && overlayCache.get(t) === undefined;
      if (hasOverlay) {
        overlayCache.setCapacity(cacheCapacityFor(tiles.length));
        previousOverlay.setCapacity(cacheCapacityFor(tiles.length));
        const wanted = nearestFirst(tiles.filter(overlayMissing), world, c.centerX, c.centerY);
        renderTiles([...wanted, ...coarse], overlayCache, overlayFailed, {
          ...overlayRenderer,
          budgetMs: Math.max(0, FRAME_BUDGET_MS - (performance.now() - frameStart)),
        });
      }

      // A tile the worker owes is not waited for here: its arrival asks for a frame.
      let pending =
        (!source && coarse.some(isMissing)) || (hasOverlay && coarse.some(overlayMissing));
      // Whether every tile in view is there, in the state asked for.
      let whole = true;
      for (const key of tiles) {
        const size = tileSizeKm(key.z, world);
        const a = worldToScreen(c, vp, key.tx * size, key.ty * size);
        const b = worldToScreen(c, vp, (key.tx + 1) * size, (key.ty + 1) * size);
        // Rounded outwards to whole device pixels, so neighbouring tiles leave no seam.
        const x0 = Math.floor(a.sx * dpr);
        const y0 = Math.floor(a.sy * dpr);
        const x1 = Math.ceil(b.sx * dpr);
        const y1 = Math.ceil(b.sy * dpr);
        // A tile that failed is not waited for: the coarser tile stands in for it.
        if (isMissing(key)) {
          whole = false;
          if (!source) pending = true;
        }
        drawPicked(pickTile(key, [cache]), key, x0, y0, x1 - x0, y1 - y0);
        if (!hasOverlay) continue;
        if (overlayMissing(key)) {
          whole = false;
          pending = true;
        }
        // The overlay tile, else the previous state's, else the nearest coarser one of either.
        drawPicked(pickTile(key, [overlayCache, previousOverlay]), key, x0, y0, x1 - x0, y1 - y0);
      }
      // Once every visible overlay tile of the new state is there, the old state's are not needed.
      if (hasOverlay && allSettled([...tiles, ...coarse], overlayCache, overlayFailed)) {
        previousOverlay.clear();
      }

      // The names, on their own canvas in CSS px (the context is scaled by the dpr).
      if (labelCanvas && labelCtx) {
        labelCtx.setTransform(1, 0, 0, 1, 0, 0);
        labelCtx.clearRect(0, 0, labelCanvas.width, labelCanvas.height);
        const names = props.current.labels;
        if (names) {
          labelCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const placed = names(tileLevel(c.scale, dpr, world), dpr, c.scale);
          const exclusions = props.current.labelExclusions?.() ?? [];
          drawLabels(labelCtx, placed, c, exclusions, vp, labelFamily, props.current.labelInRealm);
        }
        if (props.current.drawHighlights) {
          labelCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          props.current.drawHighlights(labelCtx, c, vp, labelFamily);
        }
        if (reticle) {
          // An ink ring on a paper halo, so it reads on land, sea and names alike.
          labelCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          labelCtx.beginPath();
          labelCtx.arc(vp.widthCss / 2, vp.heightCss / 2, RETICLE_PX / 2, 0, 2 * Math.PI);
          labelCtx.lineWidth = 4;
          labelCtx.strokeStyle = paper;
          labelCtx.stroke();
          labelCtx.lineWidth = 1.5;
          labelCtx.strokeStyle = ink;
          labelCtx.stroke();
        }
      }
      // Only keep going while tiles are still missing; an idle map runs no loop.
      if (pending) schedule();
      if (whole) props.current.onDrawn?.();
    }

    const measure = (entry?: ResizeObserverEntry): void => {
      const dpr = window.devicePixelRatio || 1;
      const widthCss = canvas.clientWidth;
      const heightCss = canvas.clientHeight;
      if (widthCss === 0 || heightCss === 0) return;
      // The browser's own device-pixel size of the box keeps the canvas pixel-exact at a
      // fractional dpr; without it the size is the CSS size times the dpr. A size that is not
      // within a pixel of that (an emulated dpr can report the CSS size) is not used.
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
      for (const c of labelCanvas ? [canvas, labelCanvas] : [canvas]) {
        if (c.width !== width) c.width = width;
        if (c.height !== height) c.height = height;
      }
      const dprChanged = dpr !== vp.dpr;
      vp = { widthCss, heightCss, dpr };
      if (dprChanged) resetTiles();
      if (!camera) camera = fitCamera(world, vp);
      else {
        const lim = zoomLimits(world, vp);
        camera = { ...camera, scale: Math.min(lim.max, Math.max(lim.min, camera.scale)) };
      }
      props.current.onCameraChange?.(camera);
      // The window changed under a still pointer: what it points at has too.
      reportHover();
      watchDpr();
      schedule();
    };

    // A window moved to another screen, or browser zoom, changes the dpr without a resize.
    function watchDpr(): void {
      mediaQuery?.removeEventListener("change", onDprChange);
      mediaQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      mediaQuery.addEventListener("change", onDprChange, { once: true });
    }
    function onDprChange(): void {
      measure();
    }

    const observer = new ResizeObserver((entries) => measure(entries[entries.length - 1]));
    try {
      observer.observe(canvas, { box: "device-pixel-content-box" });
    } catch {
      observer.observe(canvas); // an engine without the device-pixel box
    }

    // Pointers: one drags to pan, two pinch (zoom and pan about their midpoint). Positions are
    // in CSS px inside the canvas. Lifting one of two fingers goes on as a one-pointer pan.
    let flight = 0;
    const stopFlight = (): void => {
      if (flight) cancelAnimationFrame(flight);
      flight = 0;
    };
    /** The reader moves the map: a flight ends where it is. */
    const takeOver = (): void => {
      stopFlight();
      props.current.onTakenOver?.();
    };
    const pointers = new Map<number, Point>();
    // Where the primary pointer went down, and whether it has moved or a second one has joined
    // since: only a press that stayed put is a click.
    let press: { x: number; y: number; still: boolean } | null = null;
    const local = (e: { clientX: number; clientY: number }): Point => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onPointerDown = (e: PointerEvent): void => {
      setReticle(false);
      if (e.button !== 0) return;
      takeOver();
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, local(e));
      const at = local(e);
      press = pointers.size === 1 ? { x: at.x, y: at.y, still: true } : null;
      canvas.style.cursor = "grabbing";
    };
    const onPointerMove = (e: PointerEvent): void => {
      if (!camera) return;
      const here = local(e);
      // A pointer that really moves (not an event re-sent where it rests) takes over from the keys.
      if (!pointer || Math.abs(here.x - pointer.x) + Math.abs(here.y - pointer.y) > 2)
        setReticle(false);
      const previous = pointers.get(e.pointerId);
      if (!previous) {
        pointer = here;
        reportHover();
        return;
      }
      pointer = here;
      pointers.set(e.pointerId, here);
      if (press && Math.hypot(here.x - press.x, here.y - press.y) > CLICK_SLOP_PX)
        press.still = false;
      if (pointers.size === 1) {
        setCamera(panBy(camera, here.x - previous.x, here.y - previous.y, world));
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.entries()];
        const [idA, pa] = a!;
        const [, pb] = b!;
        // Where the pair was before this move: the moved pointer's old place and the other's.
        const old: readonly [Point, Point] = idA === e.pointerId ? [previous, pb] : [pa, previous];
        const next = pinchCamera(camera, vp, old, [pa, pb], zoomLimits(world, vp));
        setCamera(panBy(next, 0, 0, world));
      }
    };
    const endDrag = (e: PointerEvent): void => {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size === 0) canvas.style.cursor = "";
      if (pointers.size > 0 && press) press.still = false;
    };
    // A click that was not a drag and not the second of a double click picks the point it is on.
    let pickTimer = 0;
    const cancelPick = (): void => {
      if (pickTimer) clearTimeout(pickTimer);
      pickTimer = 0;
    };
    const onClick = (e: MouseEvent): void => {
      const was = press;
      press = null;
      cancelPick();
      if (!camera || !was?.still || e.detail > 1) return;
      const p = local(e);
      const w = screenToWorld(camera, vp, p.x, p.y);
      pickTimer = window.setTimeout(() => {
        pickTimer = 0;
        props.current.onPick?.(w.x, w.y);
      }, DOUBLE_CLICK_MS);
    };
    const onPointerLeave = (): void => {
      pointer = null;
      // The reticle, if shown, still says what is at the middle.
      if (!reticle) props.current.onHover?.(NaN, NaN);
    };

    const zoomBy = (sx: number, sy: number, factor: number): void => {
      if (!camera) return;
      const next = zoomAt(camera, vp, sx, sy, factor, zoomLimits(world, vp));
      setCamera(panBy(next, 0, 0, world));
    };
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      setReticle(false);
      takeOver();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vp.heightCss : 1;
      const p = local(e);
      zoomBy(p.x, p.y, 1.0015 ** -(e.deltaY * unit));
    };
    const onDoubleClick = (e: MouseEvent): void => {
      cancelPick();
      const p = local(e);
      zoomBy(p.x, p.y, 2);
    };
    zoomCentre.current = (factor) => {
      takeOver();
      zoomBy(vp.widthCss / 2, vp.heightCss / 2, factor);
    };

    // A flight to a point is a short pan at the same zoom, and one to a part of the map a longer
    // way out and in. Either ends with the place in the middle of what the panels leave in view.
    // A touch of the map or a key that moves it ends the flight.
    fly.current = (to, inset = NO_INSET) => {
      if (!camera) return;
      stopFlight();
      const from = camera;
      let goal: Camera;
      let ms = PAN_MS;
      let along: (t: number) => Camera;
      if ("bounds" in to) {
        goal = to.bounds === null ? fitCamera(world, vp) : cameraFor(to.bounds, vp, inset, world);
        ms = FLY_MS;
        const path = flightPath(from, goal, vp);
        // It sets off and lands gently.
        along = (t) => path(t * t * (3 - 2 * t));
      } else {
        const sx = (inset.left + vp.widthCss - inset.right) / 2;
        const sy = (inset.top + vp.heightCss - inset.bottom) / 2;
        const centerX = to.x - (sx - vp.widthCss / 2) / from.scale;
        const centerY = to.y - (sy - vp.heightCss / 2) / from.scale;
        goal = panBy({ ...from, centerX, centerY }, 0, 0, world);
        along = (t) => {
          const k = 1 - (1 - t) ** 3;
          return {
            ...from,
            centerX: from.centerX + (goal.centerX - from.centerX) * k,
            centerY: from.centerY + (goal.centerY - from.centerY) * k,
          };
        };
      }
      const land = (): void => {
        flight = 0;
        setCamera(goal);
        props.current.onLanded?.();
      };
      // At once where less motion is asked for, or when the map is there already.
      const [a, b] = [worldToScreen(from, vp, goal.centerX, goal.centerY), goal.scale / from.scale];
      const there =
        Math.hypot(a.sx - vp.widthCss / 2, a.sy - vp.heightCss / 2) < 1 && Math.abs(b - 1) < 0.01;
      if (there || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        land();
        return;
      }
      const t0 = performance.now();
      const step = (now: number): void => {
        const t = (now - t0) / ms;
        if (t >= 1) return land();
        setCamera(along(Math.max(0, t)));
        flight = requestAnimationFrame(step);
      };
      flight = requestAnimationFrame(step);
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!camera || e.ctrlKey || e.metaKey || e.altKey) return;
      const step = 0.1;
      switch (e.key) {
        case "Enter": {
          // Picks what is under the reticle, as a click there would.
          setReticle(true);
          const w = screenToWorld(camera, vp, vp.widthCss / 2, vp.heightCss / 2);
          props.current.onPick?.(w.x, w.y);
          break;
        }
        case "+":
        case "=":
          zoomBy(vp.widthCss / 2, vp.heightCss / 2, ZOOM_STEP);
          break;
        case "-":
        case "_":
          zoomBy(vp.widthCss / 2, vp.heightCss / 2, 1 / ZOOM_STEP);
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
        case "y":
        case "Y":
          e.preventDefault();
          props.current.onTypeYear?.();
          return;
        default:
          if (/^[1-9]$/.test(e.key) && props.current.onDigit !== undefined) {
            e.preventDefault();
            props.current.onDigit(Number(e.key));
          }
          return;
      }
      takeOver();
      setReticle(true);
      e.preventDefault();
    };
    // Focus from the keyboard (Tab, or given back by a page closed with Escape) shows the reticle;
    // focus from a click does not.
    const onFocus = (): void => {
      let visible = false;
      try {
        visible = canvas.matches(":focus-visible");
      } catch {
        // An engine without the selector: only a key shows the reticle.
      }
      if (visible) setReticle(true);
    };
    const onBlur = (): void => setReticle(false);

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("click", onClick);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("dblclick", onDoubleClick);
    canvas.addEventListener("keydown", onKeyDown);
    canvas.addEventListener("focus", onFocus);
    canvas.addEventListener("blur", onBlur);
    if (document.activeElement === canvas) onFocus();
    measure();

    return () => {
      disposed = true;
      if (source) source.onTile = null;
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
      mediaQuery?.removeEventListener("change", onDprChange);
      stopFlight();
      cancelPick();
      zoomCentre.current = () => {};
      fly.current = () => {};
      requestFrame.current = () => {};
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", endDrag);
      canvas.removeEventListener("pointercancel", endDrag);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("dblclick", onDoubleClick);
      canvas.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("focus", onFocus);
      canvas.removeEventListener("blur", onBlur);
      resetTiles();
    };
  }, [world]);

  // A new request to fly somewhere.
  const flyKey = flyTo?.key;
  useEffect(() => {
    const to = props.current.flyTo;
    if (to) fly.current(to, to.inset?.());
  }, [flyKey]);

  // A new drawing function (another year, say) is noticed by the next frame; make sure one comes.
  useEffect(
    () => requestFrame.current(),
    [drawTile, drawOverlay, labels, labelExclusions, labelRedrawKey, labelInRealm, highlightKey],
  );

  return (
    <>
      <canvas
        ref={canvasRef}
        className="map-canvas"
        tabIndex={0}
        data-reticle="off"
        aria-label="Map of the world. Drag to pan, scroll or pinch to zoom. With the keyboard, arrow keys move, plus and minus zoom, Enter opens what is at the centre, Y types a year, and 1 to 6 colour it by realms, faiths, peoples, wealth, population or trade. Question mark lists every key."
      />
      <canvas ref={labelCanvasRef} className="label-canvas" aria-hidden="true" />
      <div className="zoom-controls" role="group" aria-label="Zoom">
        <button type="button" className="quiet" onClick={() => zoomCentre.current(ZOOM_STEP)}>
          Zoom in
        </button>
        <button type="button" className="quiet" onClick={() => zoomCentre.current(1 / ZOOM_STEP)}>
          Zoom out
        </button>
      </div>
    </>
  );
}
