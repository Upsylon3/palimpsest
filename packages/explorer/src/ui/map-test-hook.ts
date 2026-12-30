import { displayName, stateAt, type FlatWorld, type World, type YearState } from "@palimpsest/core";
import { screenOf, type GlobeCamera } from "../globe/globe-camera.js";
import {
  fitCamera,
  worldToScreen,
  type Camera,
  type Viewport,
  type WorldSize,
} from "../map/camera.js";
import { drawMarks, type LitName } from "../map/highlight/draw.js";
import { computeHighlight } from "../map/highlight/geometry.js";
import { placeAt } from "../map/labels/at.js";
import {
  canvasMeasure,
  drawnBox,
  LABEL_FONT_FAMILY,
  visibleLabels,
  type InRealm,
} from "../map/labels/draw-labels.js";
import type { PlacedLabel, TextMeasure } from "../map/labels/place.js";
import type { OverlayScene } from "../map/overlay/overlay-scene.js";
import { renderOverlayTile } from "../map/overlay/render-overlay.js";
import { ROUTE_LEVEL } from "../map/overlay/routes.js";
import type { ViewColouring } from "../map/overlay/views.js";
import type { MapStyle } from "../map/style.js";
import type { WorkerTiles } from "../map/tile-client.js";
import { tileLevel, type TileKey, type TileLook } from "../map/tiles.js";
import {
  atlasTilePixels,
  countTintPixels,
  drawnSettlementsOf,
  fitTiles,
  largestLandmass,
  pixelsAdded,
  realmLandShares,
  realmUnderControls,
  symbolInkAt,
  timeTile,
} from "../test-hook-tools.js";
import type { TestHook } from "../test-hook.js";
import { sheetCamera } from "../sheets/passing.js";
import { openPage } from "./pages/page-history.js";
import { placeOf } from "./pages/place-of.js";
import type { PlanControls } from "./plan/use-plan.js";
import { refOnSheet, type Layer } from "./SheetLayer.js";
import type { MapControls } from "./use-map-state.js";

/** What the map draws with, renewed on every render. */
export interface Drawing {
  drawOverlay: (ctx: CanvasRenderingContext2D, key: TileKey) => boolean;
  labels: (level: number, dpr: number, scale: number) => PlacedLabel[];
  labelInRealm: InRealm;
  /** What the map has in colour. */
  coloured: ViewColouring;
  style: MapStyle;
  /** How its base tiles look. */
  look: TileLook;
}

interface AnyParts {
  world: World;
  map: MapControls;
  /** How many years the timeline has handed over. */
  applications: { current: number };
  plan: Pick<PlanControls, "stage">;
}

/** The parts of the map the test hook reads and drives. */
export interface MapParts extends AnyParts {
  world: FlatWorld;
  overlay: OverlayScene;
  size: WorldSize;
  /** The tile worker, or without it what draws a base tile here. */
  tiles: WorkerTiles | null;
  drawTile: ((ctx: CanvasRenderingContext2D, key: TileKey) => void) | undefined;
  measure: TextMeasure;
  labelExclusions(): readonly DOMRectReadOnly[];
  drawing: { readonly current: Drawing };
  camera: { readonly current: Camera | null };
  highlightDrawn: { readonly current: readonly LitName[] };
}

const dprNow = (): number => window.devicePixelRatio || 1;
const viewport = (dpr = 1): Viewport => {
  const box = document.querySelector(".map-canvas");
  return { widthCss: box?.clientWidth ?? 0, heightCss: box?.clientHeight ?? 0, dpr };
};

/** What the hook reads and drives of any world. */
function anyHook({ world, map, applications, plan }: AnyParts) {
  const { yearStates, now } = map;
  return {
    years: map.years,
    year: () => now.current.year,
    setYear: map.setYear,
    setView: map.setView,
    setStyle: map.setStyle,
    highlighted: () => now.current.highlighted,
    realmNames: () => {
      const { state } = now.current;
      const names: string[] = [];
      state.realmAlive.forEach((alive, id) => {
        if (alive === 1) names.push(displayName(world, { kind: "realm", id }, state.year));
      });
      return names;
    },
    battleWithOneCause: () => {
      for (const e of world.society.history.events) {
        const only = e.causes.length === 1 ? e.causes[0]! : undefined;
        if (e.type === "battle" && only?.kind === "event") {
          return { id: e.id, year: e.year, cause: only.event };
        }
      }
      return null;
    },
    yearStateStats: () => ({ ...yearStates.stats }),
    openPage: (ref) => map.open(ref, false),
    openedPage: () => openPage(now.current.pages),
    plan: () => plan.stage.current?.view() ?? null,
    yearApplications: () => applications.current,
    resetYearApplications: () => {
      applications.current = 0;
    },
  } satisfies Partial<TestHook>;
}

/** The hook of a planet: without the methods that need a flat map. */
export function planetTestHook(
  parts: AnyParts & {
    camera: { readonly current: GlobeCamera | null };
    /** The sheet that lies open. */
    open: () => Layer | null;
  },
): TestHook {
  const { world, map, camera, open } = parts;
  const { mesh } = world.geography;
  const radius = mesh.kind === "round" ? mesh.radius : 1;
  const degrees = (radians: number): number => (180 * radians) / Math.PI;
  return {
    ...anyHook(parts),
    placeOnScreen: (ref) => {
      const { state } = map.now.current;
      if (camera.current === null) return null;
      const layer = open();
      if (layer !== null) {
        const { world, overlay } = layer.ground;
        const here = refOnSheet(layer.sheet, ref);
        const at = here && placeOf(world, overlay, here, state);
        if (at === null) return null;
        const flat = sheetCamera(camera.current, layer.plan, radius);
        const { sx, sy } = worldToScreen(flat, viewport(), at.x, at.y);
        return { x: sx, y: sy };
      }
      const at = placeOf(world, null, ref, state);
      if (at === null) return null;
      const place = { x: at.x / radius, y: at.y / radius, z: at.z / radius };
      return screenOf(camera.current, viewport(), radius, place);
    },
    planet: () => {
      if (camera.current === null) return null;
      const { at, kmPerPx } = camera.current;
      const [north, east] = [degrees(Math.asin(at.z)), degrees(Math.atan2(at.y, at.x))];
      return { north, east, kmPerPx, sheet: open()?.number ?? null };
    },
  } satisfies Partial<TestHook> as unknown as TestHook;
}

/** `window.__palimpsest` for a finished world on the map screen. */
export function mapTestHook(parts: MapParts): TestHook {
  const { world, overlay, size, map, tiles, drawTile, measure, labelExclusions } = parts;
  const { drawing, camera, highlightDrawn } = parts;
  const { yearStates, now } = map;
  /** Draws the overlay as the map does, but as if the year were another state. */
  const drawAs =
    (state: YearState) =>
    (ctx: CanvasRenderingContext2D, key: TileKey): boolean => {
      const { coloured, style } = drawing.current;
      return renderOverlayTile(ctx, overlay, world, state, key, dprNow(), coloured, style);
    };
  let timingCanvas: HTMLCanvasElement | null = null;
  return {
    ...anyHook(parts),
    planet: () => null,
    highlightDrawn: () => ({
      names: highlightDrawn.current.filter((n) => n.arrow === null).map((n) => n.text),
      arrows: highlightDrawn.current.flatMap(({ text, arrow }) =>
        arrow === null ? [] : [{ text, x: arrow.x, y: arrow.y }],
      ),
    }),
    placedLabels: () => {
      const dpr = dprNow();
      const level = tileLevel(camera.current?.scale ?? 0, dpr, size);
      const names = drawing.current.labels(level, dpr, camera.current?.scale ?? 1);
      return names.map((p) => ({ kind: p.kind, text: p.text }));
    },
    timeLabelPlacement: (warm) => {
      const dpr = dprNow();
      const at = camera.current?.scale ?? 1;
      const level = tileLevel(at, dpr, size);
      // Everything the placement of a (year, level) needs: a fresh year's state, the
      // candidates and the placement, with the real text widths (a cold cache unless `warm`).
      const text = warm
        ? measure
        : canvasMeasure(
            getComputedStyle(document.documentElement).getPropertyValue("--serif").trim() ||
              LABEL_FONT_FAMILY,
          );
      const t0 = performance.now();
      const fresh = stateAt(world.society.history, now.current.year);
      const placed = placeAt(world, overlay, fresh, level, dpr, at, text);
      return { ms: performance.now() - t0, placed: placed.length };
    },
    realmShares: () => {
      const at = camera.current;
      const vp = viewport();
      const { state } = now.current;
      return realmLandShares(world, state).map((r) => ({
        ...r,
        covered:
          at === null ? 0 : realmUnderControls(world, state, r.id, at, vp, labelExclusions()),
      }));
    },
    largestLandmass: () => largestLandmass(world),
    timeOverlayTile: (z, tx, ty) => timeTile(drawing.current.drawOverlay, { z, tx, ty }),
    timeAtlasTile: (z, tx, ty) =>
      drawTile ? timeTile((ctx, key) => (drawTile(ctx, key), true), { z, tx, ty }) : NaN,
    tileMode: () => (tiles ? "worker" : "main"),
    atlasTilePixels: (z, tx, ty) =>
      atlasTilePixels(tiles, drawTile, { z, tx, ty }, drawing.current.look),
    timeHighlight: (ref) => {
      // At fit, on a canvas the size of the map that has been drawn on before, as the label
      // canvas has: the geometry (uncached), then its drawing, finished by a pixel read.
      const vp = viewport();
      const t0 = performance.now();
      const highlight = computeHighlight(world, overlay, yearStates, ref, now.current.year);
      const t1 = performance.now();
      const canvas = (timingCanvas ??= document.createElement("canvas"));
      canvas.width = vp.widthCss;
      canvas.height = vp.heightCss;
      const ctx = canvas.getContext("2d")!;
      const items = [{ highlight, strength: "hover" as const }];
      const draw = (): void => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawMarks(ctx, items, overlay, fitCamera(size, vp), vp);
        ctx.getImageData(0, 0, 1, 1);
      };
      draw();
      const t2 = performance.now();
      draw();
      return { geometry: t1 - t0, draw: performance.now() - t2 };
    },
    timeFitOverlayTiles: () =>
      fitTiles(size).map((key) => timeTile(drawing.current.drawOverlay, key)),
    tintPixels: () => {
      const draw = drawing.current.drawOverlay;
      return fitTiles(size).reduce((sum, key) => sum + countTintPixels(draw, key), 0);
    },
    routePixels: () => {
      const { state } = now.current;
      const closed: YearState = { ...state, routeActive: new Uint8Array(state.routeActive.length) };
      return pixelsAdded(drawing.current.drawOverlay, drawAs(closed), size, ROUTE_LEVEL);
    },
    drawnSettlements: () =>
      drawnSettlementsOf(camera.current, size, world, overlay, now.current.state),
    symbolInkAt: (x, y) => {
      // The same year with no settlement alive and none yet founded, so no symbol is drawn.
      const { state } = now.current;
      const none = new Uint8Array(state.settlementAlive.length);
      const bare: YearState = { ...state, year: -1, settlementAlive: none };
      return symbolInkAt(drawing.current.drawOverlay, drawAs(bare), camera.current, size, x, y);
    },
    placeOnScreen: (ref) => {
      const at = placeOf(world, overlay, ref, now.current.state);
      if (camera.current === null || at === null) return null;
      const { sx, sy } = worldToScreen(camera.current, viewport(), at.x, at.y);
      return { x: sx, y: sy };
    },
    drawnLabels: () => {
      const at = camera.current;
      if (at === null) return [];
      const vp = viewport(dprNow());
      const { labels, labelInRealm } = drawing.current;
      const placed = labels(tileLevel(at.scale, vp.dpr, size), vp.dpr, at.scale);
      return visibleLabels(placed, at, labelExclusions(), vp, labelInRealm).map((d) => ({
        kind: d.label.kind,
        text: d.label.text,
        shown: d.label.lines.join(" "),
        ref: d.label.ref,
        x: d.sx,
        y: d.sy,
        box: drawnBox(d),
      }));
    },
    labelExclusions: () =>
      labelExclusions().map(({ left, top, right, bottom }) => ({ left, top, right, bottom })),
  };
}
