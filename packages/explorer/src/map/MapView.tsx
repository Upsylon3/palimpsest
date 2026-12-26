import type { EntityRef } from "@palimpsest/core";
import { useEffect, useRef } from "react";
import { sameRef } from "../ui/refs.js";
import {
  cameraAt,
  cameraFor,
  clearOf,
  fitCamera,
  flightPath,
  middleOf,
  panBy,
  pinchCamera,
  screenToWorld,
  within,
  worldToScreen,
  zoomAt,
  zoomLimits,
  type Bounds,
  type Camera,
  type Inset,
  type Point,
  type Viewport,
} from "./camera.js";
import { followGestures, PastTheEnd } from "./gestures.js";
import { lessMotion } from "./motion.js";
import { drawLabels, LABEL_FONT_FAMILY, type InRealm, type Rect } from "./labels/draw-labels.js";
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
  type TileLook,
  type TilePick,
  type TileRenderer,
  type TileSource,
} from "./tiles.js";
import { ZoomButtons } from "./ZoomButtons.js";

/** A cached tile: a canvas drawn here, or a bitmap the tile worker drew. */
type Tile = HTMLCanvasElement | ImageBitmap;

/**
 * Where the camera is asked to go: to a point (km), at the zoom it has or at its closest; only as
 * far as it takes to have a point (km), or what is in the middle (null), clear of the panels; back
 * by as much as it made way for a panel that is gone; to a part of the map, which it zooms to fit
 * (null for the whole map); or, at once, to a view it had.
 */
export type Goal =
  | { x: number; y: number; isClosest?: boolean }
  | { clear: Point | null }
  | { comesBack: true }
  | { bounds: Bounds | null }
  | { camera: Camera };

/** A new key is a new request. */
export type Flight = { key: number } & Goal;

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
   * How the base tiles look. When it changes they are drawn again (`drawTile` is a new function
   * then) while the ones in the old look stay on screen until the new ones are ready.
   */
  look?: TileLook;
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
  onPick?: ((x: number, y: number) => void) | undefined;
  /**
   * The reader zooms in at a point (km) where the map is at its closest already: with the wheel or
   * two fingers there, or (`click`) by a double click there or a button or key, about the middle.
   */
  onZoomPast?: (x: number, y: number, by: "wheel" | "click" | "pinch") => void;
  /** Something lies over the whole map: it draws nothing until it can be seen again. */
  hidden?: boolean;
  /** The `Y` key while the map has the focus: type a year. */
  onTypeYear?: () => void;
  /** The space bar while the map has the focus: play the years, or stop them. */
  onPlay?: () => void;
  /** A digit key `1`–`9` while the map has the focus (the map views are `1` to `7`). */
  onDigit?: (digit: number) => void;
  /** The `P` key while the map has the focus: draw the map in the other style. */
  onOtherStyle?: () => void;
  /**
   * Asks the camera to fly somewhere. `inset` is read when it sets off and gives the CSS px of the
   * map the panels cover, so the place comes to the middle of what is left in view.
   */
  flyTo?: (Flight & { inset?: () => Inset }) | null;
  /** The camera the map opens with and that shows the whole of it: `fitCamera` when left out. */
  home?: (vp: Viewport) => Camera;
  /** The camera has arrived where `flyTo` asked. */
  onLanded?: () => void;
  /**
   * The reader moves the map: a press, the wheel, a zoom button or a key. It ends a flight, if the
   * map `wasFlying`.
   */
  onTakenOver?: (wasFlying: boolean) => void;
  /** A frame showed every tile in view in the state asked for (the year, the view). */
  onDrawn?: () => void;
  onCameraChange?: (c: Camera) => void;
  /**
   * Draws what is lit on the label canvas, set to CSS px, every frame: its marks at once, under
   * the names of the map, and what is to go over them when asked (`LitNames.draw`).
   */
  drawHighlights?: (
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    vp: Viewport,
    family: string,
  ) => LitNames;
  /** Changes when what is lit does, so the label canvas is drawn again. */
  highlightKey?: unknown;
}

/** The names of what is lit, which lie over those of the map. */
export interface LitNames {
  /** What they name: its own name on the map gives way to them. */
  of: readonly EntityRef[];
  /** The boxes they take up, CSS px: the other names keep clear of them. */
  boxes: readonly Rect[];
  draw(): void;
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
  look,
  drawOverlay,
  labels,
  labelExclusions,
  labelRedrawKey,
  labelInRealm,
  onHover,
  onPick,
  onZoomPast,
  hidden = false,
  onTypeYear,
  onPlay,
  onDigit,
  onOtherStyle,
  flyTo,
  home,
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
    home,
    drawTile,
    tileSource,
    look,
    drawOverlay,
    labels,
    labelExclusions,
    labelInRealm,
    onHover,
    onPick,
    onZoomPast,
    hidden,
    onTypeYear,
    onPlay,
    onDigit,
    onOtherStyle,
    flyTo,
    onLanded,
    onTakenOver,
    onDrawn,
    onCameraChange,
    drawHighlights,
  });
  props.current = {
    home,
    drawTile,
    tileSource,
    look,
    drawOverlay,
    labels,
    labelExclusions,
    labelInRealm,
    onHover,
    onPick,
    onZoomPast,
    hidden,
    onTypeYear,
    onPlay,
    onDigit,
    onOtherStyle,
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
    // The base tiles of the look before, standing in for the new ones in the same way.
    const previousBase = new TileCache<Tile>(INITIAL_CAPACITY, PINNED_LEVELS, (tile) => {
      if (!(tile instanceof HTMLCanvasElement)) tile.close();
    });
    let lastLook = props.current.look ?? "atlas";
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
    const paper = cssVar("--paper", PAPER);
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

    const whole = (): Camera => props.current.home?.(vp) ?? fitCamera(world, vp);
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
      previousBase.clear();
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
      if (disposed || !camera || props.current.hidden) return;
      const frameStart = performance.now();
      if ((props.current.tileSource ?? null) !== source) {
        lastDraw = props.current.drawTile;
        attachSource(props.current.tileSource ?? null);
      } else if ((props.current.look ?? "atlas") !== lastLook) {
        lastDraw = props.current.drawTile;
        retireTiles(cache, previousBase);
        failed.clear();
        source?.reset();
        lastWant = "";
      } else if (props.current.drawTile !== lastDraw) {
        lastDraw = props.current.drawTile;
        resetTiles();
      }
      lastLook = props.current.look ?? "atlas";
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
      previousBase.setCapacity(cacheCapacityFor(tiles.length));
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
          source.want(wanted, lastLook);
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
        drawPicked(pickTile(key, [cache, previousBase]), key, x0, y0, x1 - x0, y1 - y0);
        if (!hasOverlay) continue;
        if (overlayMissing(key)) {
          whole = false;
          pending = true;
        }
        // The overlay tile, else the previous state's, else the nearest coarser one of either.
        drawPicked(pickTile(key, [overlayCache, previousOverlay]), key, x0, y0, x1 - x0, y1 - y0);
      }
      if (allSettled([...tiles, ...coarse], cache, failed)) previousBase.clear();
      // Once every visible overlay tile of the new state is there, the old state's are not needed.
      if (hasOverlay && allSettled([...tiles, ...coarse], overlayCache, overlayFailed)) {
        previousOverlay.clear();
      }

      // The names, on their own canvas in CSS px (the context is scaled by the dpr).
      if (labelCanvas && labelCtx) {
        labelCtx.setTransform(1, 0, 0, 1, 0, 0);
        labelCtx.clearRect(0, 0, labelCanvas.width, labelCanvas.height);
        labelCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const lit = props.current.drawHighlights?.(labelCtx, c, vp, labelFamily);
        const names = props.current.labels;
        if (names) {
          let placed = names(tileLevel(c.scale, dpr, world), dpr, c.scale);
          let exclusions: readonly Rect[] = props.current.labelExclusions?.() ?? [];
          if (lit !== undefined && lit.of.length > 0) {
            placed = placed.filter((p) => !lit.of.some((ref) => sameRef(ref, p.ref)));
            exclusions = [...exclusions, ...lit.boxes];
          }
          drawLabels(labelCtx, placed, c, exclusions, vp, labelFamily, props.current.labelInRealm);
        }
        lit?.draw();
        if (reticle) {
          // An ink ring on a paper halo, so it reads on land, sea and names alike.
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
      if (!camera) camera = whole();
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

    let flight = 0;
    const stopFlight = (): void => {
      if (flight) cancelAnimationFrame(flight);
      flight = 0;
    };
    /** The reader moves the map: a flight ends where it is. */
    const takeOver = (): void => {
      const wasFlying = flight !== 0;
      stopFlight();
      props.current.onTakenOver?.(wasFlying);
    };
    const past = new PastTheEnd();
    const zoomBy = (at: Point, factor: number, by: "wheel" | "click"): void => {
      if (!camera) return;
      const limits = zoomLimits(world, vp);
      if (factor > 1 && camera.scale >= limits.max) {
        if (past.push(factor, by)) zoomPast(at, by);
        return;
      }
      past.within();
      setCamera(within(zoomAt(camera, vp, at.x, at.y, factor, limits), camera, world));
    };
    const zoomPast = (at: Point, by: "wheel" | "click" | "pinch"): void => {
      const { x, y } = screenToWorld(camera!, vp, at.x, at.y);
      props.current.onZoomPast?.(x, y, by);
    };
    const centre = (): Point => ({ x: vp.widthCss / 2, y: vp.heightCss / 2 });
    const stopFollowing = followGestures(canvas, {
      press: (moves) => {
        setReticle(false);
        if (moves) takeOver();
      },
      point: (at, dragging) => {
        if (at === null) {
          pointer = null;
          // The reticle, if shown, still says what is at the middle.
          if (!reticle) props.current.onHover?.(NaN, NaN);
          return;
        }
        // A pointer that really moves (not an event re-sent where it rests) takes over from the keys.
        if (!pointer || Math.abs(at.x - pointer.x) + Math.abs(at.y - pointer.y) > 2)
          setReticle(false);
        pointer = at;
        if (!dragging) reportHover();
      },
      drag: (dx, dy) => {
        if (camera) setCamera(panBy(camera, dx, dy, world));
      },
      pinch: (before, after) => {
        if (!camera) return;
        const limits = zoomLimits(world, vp);
        const [from, to] = [before, after].map(([a, b]) => Math.hypot(a.x - b.x, a.y - b.y)) as [
          number,
          number,
        ];
        const middle = { x: (after[0].x + after[1].x) / 2, y: (after[0].y + after[1].y) / 2 };
        if (camera.scale < limits.max || to <= from) past.within();
        else if (past.push(to / from, "pinch")) return zoomPast(middle, "pinch");
        setCamera(within(pinchCamera(camera, vp, before, after, limits), camera, world));
      },
      zoom: zoomBy,
      // It picks the point it is on.
      click: (at) => {
        if (!camera) return;
        const { x, y } = screenToWorld(camera, vp, at.x, at.y);
        props.current.onPick?.(x, y);
      },
    });
    zoomCentre.current = (factor) => {
      takeOver();
      zoomBy(centre(), factor, "click");
    };

    // How far the map has made way for the panels: from its middle to the point that has what was
    // there, or would have it, CSS px.
    let aside: Point = { x: 0, y: 0 };
    // A flight at the same zoom is a short pan, and any other a longer way out and in. One to a
    // place ends with it in the middle of what the panels leave in view.
    // A touch of the map or a key that moves it ends the flight.
    fly.current = (to, inset = NO_INSET) => {
      if (!camera) return;
      stopFlight();
      const from = camera;
      const middle = centre();
      const free = middleOf(vp, inset);
      let ends: Point = { x: free.x - middle.x, y: free.y - middle.y };
      let goal: Camera;
      let isPan = false;
      if ("camera" in to) {
        goal = to.camera;
        ends = aside;
      } else if ("bounds" in to) {
        goal = to.bounds === null ? whole() : cameraFor(to.bounds, vp, inset, world);
        if (to.bounds === null) ends = { x: 0, y: 0 };
      } else if ("x" in to) {
        isPan = !to.isClosest;
        goal = cameraAt(to, free, isPan ? from.scale : zoomLimits(world, vp).max, vp);
      } else {
        isPan = true;
        if ("clear" in to) {
          const { sx, sy } =
            to.clear === null
              ? { sx: middle.x, sy: middle.y }
              : worldToScreen(from, vp, to.clear.x, to.clear.y);
          const seen = clearOf({ x: sx, y: sy }, vp, inset);
          ends = { x: aside.x + seen.x - sx, y: aside.y + seen.y - sy };
        }
        const { centerX: x, centerY: y } = from;
        const at = { x: middle.x + ends.x - aside.x, y: middle.y + ends.y - aside.y };
        goal = cameraAt({ x, y }, at, from.scale, vp);
      }
      aside = ends;
      let ms = FLY_MS;
      const path = flightPath(from, goal, vp);
      // It sets off and lands gently.
      let along = (t: number): Camera => path(t * t * (3 - 2 * t));
      if (isPan) {
        ms = PAN_MS;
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
      if (there || lessMotion() || "camera" in to) {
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
          zoomBy(centre(), ZOOM_STEP, "click");
          break;
        case "-":
        case "_":
          zoomBy(centre(), 1 / ZOOM_STEP, "click");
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
        case " ":
          e.preventDefault();
          if (!e.repeat) props.current.onPlay?.();
          return;
        case "p":
        case "P":
          e.preventDefault();
          props.current.onOtherStyle?.();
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
      stopFollowing();
      zoomCentre.current = () => {};
      fly.current = () => {};
      requestFrame.current = () => {};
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
    [
      drawTile,
      look,
      drawOverlay,
      labels,
      labelExclusions,
      labelRedrawKey,
      labelInRealm,
      highlightKey,
      hidden,
    ],
  );

  return (
    <>
      <canvas
        ref={canvasRef}
        className="map-canvas"
        tabIndex={0}
        data-reticle="off"
        aria-label="Map of the world. Drag to pan, scroll or pinch to zoom. With the keyboard, arrow keys move, plus and minus zoom, Enter opens what is at the centre, Y types a year, Space plays the years and stops them, 1 to 7 show realms, faiths, peoples, wealth, population, trade or the land, and P turns from the painted map to the classic one and back. Question mark lists every key."
      />
      <canvas ref={labelCanvasRef} className="label-canvas" aria-hidden="true" />
      <ZoomButtons
        className="map-zoom"
        onZoom={(inwards) => zoomCentre.current(inwards ? ZOOM_STEP : 1 / ZOOM_STEP)}
      />
    </>
  );
}
