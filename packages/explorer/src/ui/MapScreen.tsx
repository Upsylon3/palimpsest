import {
  GENERATOR_VERSION,
  describePlain,
  displayName,
  meshFromData,
  stateAt,
  type EntityRef,
  type World,
  type YearState,
} from "@palimpsest/core";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPaperPattern } from "../map/atlas/paper.js";
import { createYearStates } from "../state/year-state.js";
import { labelStep, placeAt } from "../map/labels/at.js";
import {
  canvasMeasure,
  drawnBox,
  LABEL_FONT_FAMILY,
  visibleLabels,
} from "../map/labels/draw-labels.js";
import type { PlacedLabel } from "../map/labels/place.js";
import { renderTile } from "../map/atlas/render-tile.js";
import type { AtlasScene } from "../map/atlas/scene.js";
import {
  fitCamera,
  screenToWorld,
  worldToScreen,
  type Camera,
  type Viewport,
} from "../map/camera.js";
import type { OverlayScene } from "../map/overlay/overlay-scene.js";
import { renderOverlayTile } from "../map/overlay/render-overlay.js";
import { LEGEND_TITLES, legendOf } from "../map/overlay/legend.js";
import { MAP_VIEWS, viewColouring, type MapViewKind } from "../map/overlay/views.js";
import { drawHighlights as paintHighlights, type DrawnHighlight } from "../map/highlight/draw.js";
import { computeHighlight, highlightOf } from "../map/highlight/geometry.js";
import { ROUTE_LEVEL } from "../map/overlay/routes.js";
import { MapView } from "../map/MapView.js";
import { tileLevel, type TileKey } from "../map/tiles.js";
import { installTestHook, TEST_HOOK } from "../test-hook.js";
import {
  countTintPixels,
  pixelsAdded,
  drawnSettlementsOf,
  fitTiles,
  largestLandmass,
  realmLandShares,
  realmUnderControls,
  symbolInkAt,
  timeTile,
  atlasTileDigest,
} from "../test-hook-tools.js";
import type { WorldIndex } from "../worker/index-build.js";
import { Compass } from "./Compass.js";
import { PagePanel } from "./PagePanel.js";
import { CardReader } from "./HoverCard.js";
import { cardText } from "./pages/card.js";
import { chipColour } from "./chips.js";
import { Legend } from "./Legend.js";
import { Shortcuts } from "./Shortcuts.js";
import { ViewSwitcher } from "./ViewSwitcher.js";
import { nextHighlight, type Reader } from "./reader.js";
import { Search } from "./Search.js";
import { placeOf } from "./pages/facts.js";
import {
  NO_PAGES,
  back,
  close,
  forward,
  jumpYear,
  openPage,
  stopYear,
  visit,
  type PageHistory,
} from "./pages/page-history.js";
import { Timeline, type TimelineHandle, type TimelineMark } from "./Timeline.js";
import { marksFor } from "./pages/marks.js";
import {
  HOVER_ROWS_MAX,
  cellFigures,
  hoverRows,
  landmarkNear,
  scaleBar,
  settlementNear,
} from "./map-info.js";
import { encodeView, pageExists, showInAddress, type SharedView } from "./share.js";
import type { WorkerTiles } from "../map/tile-client.js";

/** The most (year, level, dpr) placements kept; a timeline drag asks for many years. */
const PLACEMENTS_KEPT = 48;
/** Air kept round a control, CSS px. */
const CONTROL_AIR = 6;

/**
 * Where the controls are, in CSS px of the map canvas: the top-left group (New world and the search box), the timeline (with the seed
 * chip), the compass and the scale bar, each measured from the DOM. The info panel comes and goes
 * with the hover, so its corner is reserved from the start through `.hover-sizer`, a hidden panel
 * of the same width and as many rows as the panel can have, which never changes size with the
 * content: no name is drawn there and then vanishes on the first hover.
 */
function controlRects(screen: HTMLElement): DOMRectReadOnly[] {
  const canvas = screen.querySelector(".map-canvas");
  if (!canvas) return [];
  const origin = canvas.getBoundingClientRect();
  const rects: DOMRectReadOnly[] = [];
  const selectors =
    ":scope > .map-top, .zoom-controls, .view-switcher, .map-legend, .scale-bar, .bottom-bar, .version-notice, .compass, .hover-sizer, .page-panel";
  for (const el of screen.querySelectorAll(selectors)) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    rects.push(
      new DOMRect(
        r.left - origin.left - CONTROL_AIR,
        r.top - origin.top - CONTROL_AIR,
        r.width + 2 * CONTROL_AIR,
        r.height + 2 * CONTROL_AIR,
      ),
    );
  }
  return rects;
}

interface Props {
  world: World;
  scene: AtlasScene;
  overlay: OverlayScene;
  index: WorldIndex;
  /** The view a shared link asked for: its year and page are shown first. */
  shared?: SharedView;
  /** The tile worker, which holds the atlas scene; without it the tiles are drawn here. */
  tiles?: WorkerTiles | null;
  onNewWorld: () => void;
}

/** What a link to this world, year and page shares. */
function viewOf(world: World, year: number, page: EntityRef | null, view: MapViewKind): SharedView {
  const s = world.settings;
  return {
    seed: s.seed,
    size: s.size,
    years: s.historyYears,
    version: GENERATOR_VERSION,
    year,
    ...(page === null ? {} : { page: { kind: page.kind, id: page.id } }),
    ...(view === "political" ? {} : { view }),
  };
}

/** A ref as a key: "realm:3", or "" for none. */
const refKey = (r: EntityRef | null): string => (r === null ? "" : `${r.kind}:${r.id}`);

/**
 * The finished world: the atlas map with a scale bar, a compass, a hover panel, the timeline, New
 * world and, once something is clicked, the page panel.
 */
export function MapScreen({ world, scene, overlay, index, shared, tiles, onNewWorld }: Props) {
  const mesh = useMemo(() => meshFromData(world.geography.mesh), [world]);
  const size = useMemo(() => ({ width: mesh.width, height: mesh.height }), [mesh]);
  // With the tile worker the scene's buffers are the worker's: nothing here may draw from them.
  const drawTile = useMemo(() => {
    if (tiles) return undefined;
    const paper = createPaperPattern(document.createElement("canvas").getContext("2d")!);
    return (ctx: CanvasRenderingContext2D, key: TileKey): void =>
      renderTile(ctx, scene, size, key, paper);
  }, [scene, size, tiles]);

  // The year the political layer shows: the present until a timeline (or a test) says otherwise.
  const years = world.society.history.years;
  const [year, setYear] = useState(() => Math.min(years, shared?.year ?? years));
  // A year's state is built once and kept (the 8 latest years), so stepping back and forth, and a
  // drag that revisits a year, cost nothing; the overlay and label caches are keyed by the object.
  const yearStates = useMemo(() => createYearStates(world), [world]);
  const state = useMemo(() => yearStates(year), [yearStates, year]);
  // What colours the land: the shared link's view, else the political view, until one is picked.
  const [view, setView] = useState<MapViewKind>(() => shared?.view ?? "political");
  const colouring = useMemo(
    () => viewColouring(view, world, overlay, state),
    [view, world, overlay, state],
  );
  const drawOverlay = useMemo(
    () =>
      (ctx: CanvasRenderingContext2D, key: TileKey): boolean =>
        renderOverlayTile(ctx, overlay, world, state, key, window.devicePixelRatio || 1, colouring),
    [overlay, world, state, colouring],
  );

  // The names: placed per (year, level, dpr) the first time they are wanted, then kept.
  const measure = useMemo(() => {
    const family = getComputedStyle(document.documentElement).getPropertyValue("--serif").trim();
    return canvasMeasure(family || LABEL_FONT_FAMILY);
  }, []);
  const placements = useRef(new Map<string, PlacedLabel[]>());
  useEffect(() => placements.current.clear(), [world, overlay]);
  const labels = useMemo(
    () =>
      (level: number, dpr: number, scale: number): PlacedLabel[] => {
        const { step } = labelStep(scale);
        const key = `${state.year}/${level}/${dpr}/${step}`;
        const kept = placements.current.get(key);
        if (kept !== undefined) return kept;
        const placed = placeAt(world, overlay, state, level, dpr, scale, measure);
        placements.current.set(key, placed);
        if (placements.current.size > PLACEMENTS_KEPT) {
          placements.current.delete(placements.current.keys().next().value!);
        }
        return placed;
      },
    [world, overlay, state, size, measure],
  );
  // A realm's name slides only where its whole box stays in the realm in the year shown.
  const labelInRealm = useMemo(
    () =>
      (realm: number, x: number, y: number): boolean => {
        const cell = mesh.cellAt(x, y);
        const province = cell < 0 ? -1 : (world.provinces.provinceOf[cell] ?? -1);
        return province >= 0 && state.provinceOwner[province] === realm;
      },
    [mesh, world, state],
  );
  const labelInRealmNow = useRef(labelInRealm);
  labelInRealmNow.current = labelInRealm;
  // The controls' rectangles are measured once and kept until the layout may have changed: after
  // a render (a panel appears, the scale bar changes) and when the screen is resized.
  const screen = useRef<HTMLElement>(null);
  const controls = useRef<DOMRectReadOnly[] | null>(null);
  const labelExclusions = useCallback(() => {
    if (controls.current === null && screen.current)
      controls.current = controlRects(screen.current);
    return controls.current ?? [];
  }, []);
  useLayoutEffect(() => {
    controls.current = null;
  });
  useEffect(() => {
    const el = screen.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      controls.current = null;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // How many years the timeline has handed over (for the throttle test through the hook).
  const applications = useRef(0);
  const scaleNow = useRef<number | null>(null);
  const cameraNow = useRef<Camera | null>(null);
  const latest = useRef({ year, drawOverlay, labels, state, view });
  latest.current = { year, drawOverlay, labels, state, view };

  // The pages: what a click or a link opened, as a history. A link to a place also pans the map.
  // A shared link's page opens at once; the map pans to it once it has a camera.
  const [sharedPage] = useState(() =>
    shared?.page !== undefined && pageExists(world, shared.page) ? shared.page : null,
  );
  const pendingFlight = useRef(sharedPage);
  const [pages, setPages] = useState<PageHistory>(() =>
    sharedPage === null ? NO_PAGES : visit(NO_PAGES, sharedPage),
  );
  const pagesNow = useRef(pages);
  pagesNow.current = pages;
  const [flight, setFlight] = useState<{ x: number; y: number; key: number } | null>(null);
  const flyTo = useCallback(
    (ref: EntityRef | null) => {
      const at = ref === null ? null : placeOf(world, ref, latest.current.state);
      if (at !== null) setFlight((was) => ({ ...at, key: (was?.key ?? 0) + 1 }));
    },
    [world],
  );
  const go = useCallback(
    (next: PageHistory, pan: boolean) => {
      setPages(next);
      if (pan) flyTo(openPage(next));
    },
    [flyTo],
  );
  // A click opens the nearest drawn settlement within reach, else the province, else the lake or
  // the water under it: the same settlement the hover panel names.
  const onPick = useCallback(
    (x: number, y: number) => {
      const at = scaleNow.current;
      if (at === null) return;
      const dpr = window.devicePixelRatio || 1;
      const level = tileLevel(at, dpr, size);
      const settlement = settlementNear(world, overlay, latest.current.state, level, at, x, y, dpr);
      const landmark =
        settlement >= 0 ? -1 : landmarkNear(world, latest.current.state, level, at, x, y, dpr);
      const cell = mesh.cellAt(x, y);
      let ref: EntityRef | null = null;
      if (settlement >= 0) ref = { kind: "settlement", id: settlement };
      else if (landmark >= 0) ref = { kind: "landmark", id: landmark };
      else if (cell >= 0) {
        const province = world.provinces.provinceOf[cell] ?? -1;
        const lake = world.geography.hydrology.lakeOf[cell] ?? -1;
        const water = world.geography.waterBodyOf[cell] ?? -1;
        if (province >= 0) ref = { kind: "province", id: province };
        else if (lake >= 0) ref = { kind: "lake", id: lake };
        else if (water >= 0) ref = { kind: "water", id: water };
      }
      if (ref !== null) go(visit(pagesNow.current, ref), false);
    },
    [mesh, world, overlay, size, go],
  );
  // How much of the map the panel covers, CSS px: the right side, or the bottom for the sheet.
  const inset = useCallback(() => {
    const canvas = screen.current?.querySelector(".map-canvas");
    const panel = screen.current?.querySelector(".page-panel");
    const none = { left: 0, top: 0, right: 0, bottom: 0 };
    if (!canvas || !panel) return none;
    const c = canvas.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    return p.width >= c.width - 1
      ? { ...none, bottom: Math.max(0, c.bottom - p.top) }
      : { ...none, right: Math.max(0, c.right - p.left) };
  }, []);
  const mapFlight = useMemo(() => (flight === null ? null : { ...flight, inset }), [flight, inset]);
  // Closing the page: the place in the middle of the map the panel left in view comes to the
  // middle of the whole map, so what the reader was looking at stays in front of them.
  // Back and Forward come to a stop: its page, and the year it sets when it is either side of a
  // jump. The map flies only when the page changes.
  const step = useCallback(
    (next: PageHistory) => {
      const year = stopYear(next);
      if (year !== null) setYear(Math.min(years, Math.max(0, year)));
      const was = openPage(pagesNow.current);
      const now = openPage(next);
      go(next, now !== null && (was === null || refKey(was) !== refKey(now)));
    },
    [go, years],
  );
  const onBack = useCallback(() => step(back(pagesNow.current)), [step]);
  const onForward = useCallback(() => step(forward(pagesNow.current)), [step]);
  // What a name in text points at, lit up on the map while the pointer or the focus is on it.
  const [highlighted, setHighlighted] = useState<EntityRef | null>(null);
  const highlightedNow = useRef(highlighted);
  highlightedNow.current = highlighted;
  // The chips read the year being drawn; the reader itself stays the same object across years.
  const chipState = useRef(state);
  chipState.current = state;
  const chipView = useRef(colouring);
  chipView.current = colouring;
  // A year link followed or a year typed: a jump (the page history records it, with the page).
  const jumpToYear = useCallback(
    (y: number) => {
      const to = Math.min(years, Math.max(0, Math.round(y)));
      setPages(jumpYear(pagesNow.current, latest.current.year, to));
      setYear(to);
    },
    [years],
  );
  const timeline = useRef<TimelineHandle>(null);
  const reader = useMemo<Reader>(
    () => ({
      open: (ref) => go(visit(pagesNow.current, ref), true),
      hover: (ref) => setHighlighted((was) => nextHighlight(was, { type: "hover", ref })),
      unhover: (ref) => setHighlighted((was) => nextHighlight(was, { type: "unhover", ref })),
      goToYear: jumpToYear,
      chip: (ref) => chipColour(overlay, chipState.current, ref, chipView.current),
    }),
    // A new view makes a new reader, so every chip in text takes the view's colour.
    [go, overlay, jumpToYear, view],
  );
  const legend = useMemo(() => legendOf(colouring, world, state), [colouring, world, state]);
  // What is lit, drawn over the labels each frame; the test hook reads what was drawn last.
  const highlightDrawn = useRef<ReturnType<typeof paintHighlights>>({ names: [], arrows: [] });
  const timingCanvas = useRef<HTMLCanvasElement | null>(null);
  // The open page's subject stays faintly outlined (followed through the years) under a hover.
  const subject = openPage(pages);
  // The open page's events, marked on the timeline in the order of their years.
  const subjectKey = refKey(subject);
  const marks = useMemo((): TimelineMark[] => {
    const events = world.society.history.events;
    return marksFor(world, index, subject)
      .map((id) => {
        const e = events[id]!;
        return { year: e.year, event: id, label: `Year ${e.year}: ${describePlain(world, e)}` };
      })
      .sort((a, b) => a.year - b.year || a.event - b.event);
    // The key stands for the subject, which a new history may hold as a new object.
  }, [world, index, subjectKey]);
  const highlightKey = `${refKey(highlighted)}|${refKey(subject)}|${year}`;
  const drawHighlights = useCallback(
    (ctx: CanvasRenderingContext2D, camera: Camera, vp: Viewport, family: string) => {
      const items: DrawnHighlight[] = [];
      if (subject !== null && refKey(subject) !== refKey(highlighted)) {
        const highlight = highlightOf(world, overlay, yearStates, subject, year);
        items.push({ highlight, strength: "follow" });
      }
      if (highlighted !== null) {
        const highlight = highlightOf(world, overlay, yearStates, highlighted, year);
        items.push({ highlight, strength: "hover" });
      }
      highlightDrawn.current = paintHighlights(ctx, items, overlay, camera, vp, inset(), family);
    },
    // The key stands for the subject and the hover, which are new objects on every render.
    [world, overlay, yearStates, highlightKey, inset],
  );
  const cardFor = useCallback(
    (ref: EntityRef) => cardText(world, index, state, ref),
    [world, index, state],
  );
  const closePage = useCallback(() => {
    const camera = cameraNow.current;
    const canvas = screen.current?.querySelector<HTMLElement>(".map-canvas");
    let at: { x: number; y: number } | null = null;
    if (camera && canvas) {
      const room = inset();
      const vp = { widthCss: canvas.clientWidth, heightCss: canvas.clientHeight, dpr: 1 };
      const sx = (room.left + vp.widthCss - room.right) / 2;
      const sy = (room.top + vp.heightCss - room.bottom) / 2;
      at = screenToWorld(camera, vp, sx, sy);
    }
    go(close(), false);
    // The pan starts once the panel is gone, so its inset is then nothing.
    if (at !== null) setFlight((was) => ({ ...at, key: (was?.key ?? 0) + 1 }));
  }, [inset, go]);
  const pageOpen = openPage(pages) !== null;
  useEffect(() => {
    // The whole hook, and what it needs, is behind the constant, so production builds drop it.
    if (!TEST_HOOK) return;
    return installTestHook({
      years,
      year: () => latest.current.year,
      setYear: (y) => setYear(Math.min(years, Math.max(0, Math.round(y)))),
      setView,
      highlighted: () => highlightedNow.current,
      highlightDrawn: () => highlightDrawn.current,
      placedLabels: () => {
        const dpr = window.devicePixelRatio || 1;
        const level = tileLevel(scaleNow.current ?? 0, dpr, size);
        const names = latest.current.labels(level, dpr, scaleNow.current ?? 1);
        return names.map((p) => ({ kind: p.kind, text: p.text }));
      },
      timeLabelPlacement: (warm) => {
        const dpr = window.devicePixelRatio || 1;
        const at = scaleNow.current ?? 1;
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
        const fresh = stateAt(world.society.history, latest.current.year);
        const placed = placeAt(world, overlay, fresh, level, dpr, at, text);
        return { ms: performance.now() - t0, placed: placed.length };
      },
      realmNames: () => {
        const { state: now } = latest.current;
        const names: string[] = [];
        now.realmAlive.forEach((alive, id) => {
          if (alive === 1) names.push(displayName(world, { kind: "realm", id }, now.year));
        });
        return names;
      },
      realmShares: () => {
        const camera = cameraNow.current;
        const box = document.querySelector(".map-canvas");
        const vp = { widthCss: box?.clientWidth ?? 0, heightCss: box?.clientHeight ?? 0, dpr: 1 };
        const state = latest.current.state;
        return realmLandShares(world, state).map((r) => ({
          ...r,
          covered:
            camera === null
              ? 0
              : realmUnderControls(world, state, r.id, camera, vp, labelExclusions()),
        }));
      },
      largestLandmass: () => largestLandmass(world),
      timeOverlayTile: (z, tx, ty) => timeTile(latest.current.drawOverlay, { z, tx, ty }),
      timeAtlasTile: (z, tx, ty) =>
        drawTile ? timeTile((ctx, key) => (drawTile(ctx, key), true), { z, tx, ty }) : NaN,
      tileMode: () => (tiles ? "worker" : "main"),
      atlasTileDigest: (z, tx, ty) => atlasTileDigest(tiles ?? null, drawTile, { z, tx, ty }),
      timeHighlight: (ref) => {
        // At fit, on a canvas the size of the map that has been drawn on before, as the label
        // canvas has: the geometry (uncached), then its drawing, finished by a pixel read.
        const box = document.querySelector(".map-canvas");
        const vp = { widthCss: box?.clientWidth ?? 0, heightCss: box?.clientHeight ?? 0, dpr: 1 };
        const t0 = performance.now();
        const highlight = computeHighlight(world, overlay, yearStates, ref, latest.current.year);
        const t1 = performance.now();
        const canvas = (timingCanvas.current ??= document.createElement("canvas"));
        canvas.width = vp.widthCss;
        canvas.height = vp.heightCss;
        const ctx = canvas.getContext("2d")!;
        const none = { left: 0, top: 0, right: 0, bottom: 0 };
        const items = [{ highlight, strength: "hover" as const }];
        const draw = (): void => {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          paintHighlights(ctx, items, overlay, fitCamera(size, vp), vp, none, "serif");
          ctx.getImageData(0, 0, 1, 1);
        };
        draw();
        const t2 = performance.now();
        draw();
        return { geometry: t1 - t0, draw: performance.now() - t2 };
      },
      timeFitOverlayTiles: () =>
        fitTiles(size).map((key) => timeTile(latest.current.drawOverlay, key)),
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
      tintPixels: () => {
        const draw = latest.current.drawOverlay;
        return fitTiles(size).reduce((sum, key) => sum + countTintPixels(draw, key), 0);
      },
      routePixels: () => {
        const shown = latest.current.state;
        const closed: YearState = {
          ...shown,
          routeActive: new Uint8Array(shown.routeActive.length),
        };
        const dpr = window.devicePixelRatio || 1;
        const drawClosed = (ctx: CanvasRenderingContext2D, key: TileKey): boolean =>
          renderOverlayTile(ctx, overlay, world, closed, key, dpr);
        return pixelsAdded(latest.current.drawOverlay, drawClosed, size, ROUTE_LEVEL);
      },
      drawnSettlements: () =>
        drawnSettlementsOf(cameraNow.current, size, world, overlay, latest.current.state),
      symbolInkAt: (x, y) => {
        // The same year with no settlement alive and none yet founded, so no symbol is drawn.
        const bare: YearState = {
          ...latest.current.state,
          year: -1,
          settlementAlive: new Uint8Array(latest.current.state.settlementAlive.length),
        };
        const drawBare = (ctx: CanvasRenderingContext2D, key: TileKey): boolean =>
          renderOverlayTile(ctx, overlay, world, bare, key, window.devicePixelRatio || 1);
        return symbolInkAt(latest.current.drawOverlay, drawBare, cameraNow.current, size, x, y);
      },
      openPage: (ref) => go(visit(pagesNow.current, ref), false),
      openedPage: () => openPage(pagesNow.current),
      placeOnScreen: (ref) => {
        const camera = cameraNow.current;
        const box = document.querySelector(".map-canvas");
        const at = placeOf(world, ref, latest.current.state);
        if (!camera || !box || at === null) return null;
        const vp = { widthCss: box.clientWidth, heightCss: box.clientHeight, dpr: 1 };
        const { sx, sy } = worldToScreen(camera, vp, at.x, at.y);
        return { x: sx, y: sy };
      },
      yearApplications: () => applications.current,
      resetYearApplications: () => {
        applications.current = 0;
      },
      drawnLabels: () => {
        const camera = cameraNow.current;
        const box = document.querySelector(".map-canvas");
        if (!camera || !box) return [];
        const dpr = window.devicePixelRatio || 1;
        const vp = { widthCss: box.clientWidth, heightCss: box.clientHeight, dpr };
        const placed = latest.current.labels(tileLevel(camera.scale, dpr, size), dpr, camera.scale);
        return visibleLabels(placed, camera, labelExclusions(), vp, labelInRealmNow.current).map(
          (d) => ({
            kind: d.label.kind,
            text: d.label.text,
            shown: d.label.lines.join(" "),
            ref: d.label.ref,
            x: d.sx,
            y: d.sy,
            box: drawnBox(d),
          }),
        );
      },
      labelExclusions: () =>
        labelExclusions().map((r) => ({
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
        })),
    });
  }, [years, world, overlay, size, measure, yearStates, go, labelExclusions, drawTile, tiles]);

  // Only the scale and the hovered cell are state, so panning alone re-renders nothing here.
  const [scale, setScale] = useState<number | null>(null);
  const onCameraChange = useCallback(
    (c: Camera) => {
      scaleNow.current = c.scale;
      cameraNow.current = c;
      setScale(c.scale);
      const ref = pendingFlight.current;
      if (ref !== null) {
        pendingFlight.current = null;
        flyTo(ref);
      }
    },
    [flyTo],
  );

  // The address bar shows a link to this world, year and page: at once, then 300 ms after the
  // year or the page last changed, so a drag along the timeline does not rewrite it every frame.
  const addressWritten = useRef(false);
  useEffect(() => {
    const hash = encodeView(viewOf(world, year, openPage(pages), view));
    if (!addressWritten.current) {
      addressWritten.current = true;
      showInAddress(hash);
      return;
    }
    const timer = window.setTimeout(() => showInAddress(hash), 300);
    return () => window.clearTimeout(timer);
  }, [world, year, pages, view]);

  // A link made by another version may not make the same world: say so until dismissed.
  const [notice, setNotice] = useState(
    shared !== undefined && shared.version !== GENERATOR_VERSION ? shared.version : null,
  );

  // Copy link: the address of what is shown now, confirmed (or not) in a live region.
  const [copyStatus, setCopyStatus] = useState("");
  const copyTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(copyTimer.current), []);
  const copyLink = useCallback(() => {
    const now = latest.current;
    showInAddress(encodeView(viewOf(world, now.year, openPage(pagesNow.current), now.view)));
    const say = (text: string): void => {
      setCopyStatus(text);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopyStatus(""), 3000);
    };
    const failed = (): void => say("The link could not be copied");
    // navigator.clipboard is missing outside a secure context.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (clipboard === undefined) failed();
    else clipboard.writeText(window.location.href).then(() => say("Link copied"), failed);
  }, [world]);

  // What is under the pointer: the cell, and the settlement whose drawn symbol is within reach.
  // Both are re-read when the pointer moves, the camera moves under it or the year changes, and
  // the state only changes when one of them does.
  const pointerKm = useRef<{ x: number; y: number } | null>(null);
  const [hover, setHover] = useState({ cell: -1, settlement: -1, landmark: -1 });
  const readHover = useCallback(() => {
    const p = pointerKm.current;
    const at = scaleNow.current;
    const next = { cell: -1, settlement: -1, landmark: -1 };
    if (p !== null) {
      next.cell = mesh.cellAt(p.x, p.y);
      if (at !== null) {
        const dpr = window.devicePixelRatio || 1;
        const level = tileLevel(at, dpr, size);
        next.settlement = settlementNear(
          world,
          overlay,
          latest.current.state,
          level,
          at,
          p.x,
          p.y,
          dpr,
        );
        next.landmark = landmarkNear(world, latest.current.state, level, at, p.x, p.y, dpr);
      }
    }
    setHover((was) =>
      was.cell === next.cell && was.settlement === next.settlement && was.landmark === next.landmark
        ? was
        : next,
    );
  }, [mesh, world, overlay, size]);
  const onHover = useCallback(
    (x: number, y: number) => {
      pointerKm.current = Number.isNaN(x) ? null : { x, y };
      readHover();
    },
    [readHover],
  );
  // In a layout effect, so a year change never shows a settlement that year has thinned away.
  useLayoutEffect(readHover, [state, readHover]);

  const bar = scale === null ? null : scaleBar(scale);
  const figures = cellFigures(world.geography, hover.cell);
  const rows =
    figures === null
      ? []
      : [...figures.rows, ...hoverRows(world, state, hover.cell, hover.settlement, hover.landmark)];

  return (
    <CardReader base={reader} text={cardFor}>
      <main className={pageOpen ? "map-screen page-open" : "map-screen"} ref={screen}>
        <MapView
          world={size}
          {...(drawTile ? { drawTile } : {})}
          tileSource={tiles ?? null}
          drawOverlay={drawOverlay}
          onTypeYear={() => timeline.current?.typeYear()}
          onDigit={(d) => {
            const picked = MAP_VIEWS[d - 1];
            if (picked !== undefined) setView(picked.kind);
          }}
          labels={labels}
          labelExclusions={labelExclusions}
          labelRedrawKey={pageOpen}
          labelInRealm={labelInRealm}
          onHover={onHover}
          onPick={onPick}
          flyTo={mapFlight}
          onCameraChange={onCameraChange}
          drawHighlights={drawHighlights}
          highlightKey={highlightKey}
        />
        <ViewSwitcher view={view} onView={setView}>
          {view !== "political" && <Legend title={LEGEND_TITLES[view]} legend={legend} />}
        </ViewSwitcher>
        <div className="map-top">
          <button type="button" className="quiet" onClick={onNewWorld}>
            New world
          </button>
          <Search world={world} index={index} year={year} />
        </div>
        <div className="hover-panel hover-sizer" aria-hidden="true">
          <p className="hover-title">&nbsp;</p>
          <dl>
            {Array.from({ length: HOVER_ROWS_MAX }, (_, i) => (
              <div key={i}>
                <dt>&nbsp;</dt>
              </div>
            ))}
          </dl>
        </div>
        {figures !== null && (
          <div className="hover-panel" role="group" aria-label="Cell details">
            <p className="hover-title">{figures.title}</p>
            <dl>
              {rows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd title={value}>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
        {bar !== null && (
          <div className="scale-bar" role="group" aria-label="Scale">
            <span className="scale-label">{bar.label}</span>
            <span className="scale-line" style={{ width: `${bar.px}px` }} aria-hidden="true" />
          </div>
        )}
        <div className="bottom-bar">
          {notice !== null && (
            <div className="version-notice" role="status">
              <p>
                This link was made with version {notice}. This is version {GENERATOR_VERSION}, so
                the world may not be the same.
              </p>
              <button type="button" className="quiet" onClick={() => setNotice(null)}>
                Dismiss
              </button>
            </div>
          )}
          <Timeline
            ref={timeline}
            years={years}
            year={year}
            onYearTyped={jumpToYear}
            marks={marks}
            onMark={jumpToYear}
            onYear={(y) => {
              if (TEST_HOOK) applications.current++;
              setYear(Math.min(years, Math.max(0, y)));
            }}
          />
          <div className="seed-row">
            <p className="seed-chip">
              Seed "{world.settings.seed}" · {world.settings.size} · v{GENERATOR_VERSION}
            </p>
            <button type="button" className="quiet" onClick={copyLink}>
              Copy link
            </button>
            <span className="copy-status" aria-live="polite">
              {copyStatus}
            </span>
          </div>
        </div>
        <Compass />
        <Shortcuts />
        <PagePanel
          world={world}
          index={index}
          state={state}
          history={pages}
          onBack={onBack}
          onForward={onForward}
          onClose={closePage}
        />
      </main>
    </CardReader>
  );
}
