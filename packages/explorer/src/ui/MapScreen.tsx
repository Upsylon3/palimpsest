import {
  describePlain,
  meshFromData,
  type EntityRef,
  type FlatWorld,
  type Stories,
} from "@palimpsest/core";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPaperPattern } from "../map/atlas/paper.js";
import { labelStep, placeAt } from "../map/labels/at.js";
import { canvasMeasure, LABEL_FONT_FAMILY } from "../map/labels/draw-labels.js";
import type { PlacedLabel } from "../map/labels/place.js";
import { renderTile } from "../map/atlas/render-tile.js";
import type { AtlasScene } from "../map/atlas/scene.js";
import { asideCamera, fitCamera, type Camera, type Inset, type Viewport } from "../map/camera.js";
import { landBounds, type OverlayScene } from "../map/overlay/overlay-scene.js";
import { renderOverlayTile } from "../map/overlay/render-overlay.js";
import { LEGEND_TITLES, legendOf } from "../map/overlay/legend.js";
import { hasMoreSigns, signsOf } from "../map/overlay/signs.js";
import { MAP_VIEWS, onlyEntry, onMap, regionAt, viewColouring } from "../map/overlay/views.js";
import {
  boxesOf,
  drawLitNames,
  drawMarks,
  litNames,
  type DrawnHighlight,
  type LitName,
} from "../map/highlight/draw.js";
import { highlightOf } from "../map/highlight/geometry.js";
import { drawLight, drawSign, lightOf, lightOfGood } from "../map/highlight/light.js";
import { MapView, type LitNames } from "../map/MapView.js";
import { lookOf } from "../map/style.js";
import { tileLevel, type TileKey } from "../map/tiles.js";
import { installTestHook, TEST_HOOK } from "../test-hook.js";
import { recipeOf, type KeptWorld } from "../saves/kept-world.js";
import type { WorldIndex } from "../worker/index-build.js";
import { canvasInView } from "./canvas-in-view.js";
import { Compass } from "./Compass.js";
import { Notice } from "./Notice.js";
import { PagePanel } from "./PagePanel.js";
import { CardReader } from "./HoverCard.js";
import { cardText } from "./pages/card.js";
import { chipColour } from "./chips.js";
import { Legend, samePointed, type Pointed } from "./Legend.js";
import { RadioRow } from "./RadioRow.js";
import { Shortcuts } from "./Shortcuts.js";
import { ViewSwitcher } from "./ViewSwitcher.js";
import { mapTestHook } from "./map-test-hook.js";
import type { Reader } from "./reader.js";
import { Search } from "./Search.js";
import { SignKey } from "./SignKey.js";
import { openPage } from "./pages/page-history.js";
import { PlanView } from "./plan/PlanView.js";
import { usePlan } from "./plan/use-plan.js";
import { Timeline, type TimelineHandle } from "./Timeline.js";
import type { TimelineMark } from "./timeline-scale.js";
import { subjectEvents } from "./pages/subject-events.js";
import {
  HOVER_ROWS_MAX,
  HOVER_ROWS_SHORT,
  hoverCard,
  landmarkNear,
  scaleBar,
  settlementNear,
} from "./map-info.js";
import { chosenText } from "./settings-text.js";
import { encodeView, showInAddress, type SharedView } from "./share.js";
import type { WorkerTiles } from "../map/tile-client.js";
import type { WealthMeasure } from "../state/province-figures.js";
import { refKey } from "./refs.js";
import { Cover } from "./show/Cover.js";
import { TourCard } from "./tour/TourCard.js";
import { useTour } from "./tour/use-tour.js";
import { useMapState, type MapShown } from "./use-map-state.js";
import { usePlay } from "./use-play.js";
import { useSave } from "./use-save.js";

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
  const origin = screen.getBoundingClientRect();
  const rects: DOMRectReadOnly[] = [];
  const selectors =
    ":scope > .map-top, .zoom-controls, .view-switcher, .map-legend, .scale-bar, .bottom-bar, .notice, .compass, .hover-sizer, .page-panel, .tour-card";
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
  world: FlatWorld;
  scene: AtlasScene;
  overlay: OverlayScene;
  index: WorldIndex;
  /** What the world has to tell. */
  stories: Stories;
  /** Whether the map opens with the tour of the stories, as it does for a world new to the reader. */
  opensTour: boolean;
  /** The world's entry among the kept worlds, once it has been stored. */
  kept: Promise<KeptWorld | null>;
  /** Whether it was already saved when it was opened. */
  wasSaved: boolean;
  /** The view a shared link asked for: its year and page are shown first. */
  shared?: SharedView;
  /** The tile worker, which holds the atlas scene; without it the tiles are drawn here. */
  tiles?: WorkerTiles | null;
  /** The last picture of the world in the making, which the map takes the place of. */
  cover?: HTMLCanvasElement | null;
  onNewWorld: () => void;
}

/** `?tour=off` in the address opens a new world without its tour; the browser tests use it. */
const tourOff = (): boolean => new URLSearchParams(window.location.search).get("tour") === "off";

/** On a phone the legend would lie over the world: it starts folded there. */
const legendStartsOpen = (): boolean => !window.matchMedia("(max-width: 899.98px)").matches;
/** Whether an open legend covers the land: there it folds once something is chosen in it. */
const isNarrow = (): boolean =>
  window.matchMedia("(max-width: 639.98px), (max-height: 499.98px)").matches;

/** The two things the wealth view can go by, for the switch in its legend. */
const WEALTH_BY: readonly { value: WealthMeasure; label: string }[] = [
  { value: "person", label: "Per person" },
  { value: "all", label: "In all" },
];

/** What a link to this world, and to what is shown of it, shares. */
function viewOf(
  world: FlatWorld,
  { year, pages, view, wealthBy, style }: MapShown,
  plan: number | undefined,
): SharedView {
  const page = openPage(pages);
  return {
    ...recipeOf(world),
    year,
    ...(page === null ? {} : { page: { kind: page.kind, id: page.id } }),
    view,
    wealth: wealthBy,
    style,
    ...(plan === undefined ? {} : { plan }),
  };
}

/**
 * The finished world: the atlas map with a scale bar, a compass, a hover panel, the timeline, New
 * world and, once something is clicked, the page panel.
 */
export function MapScreen({
  world,
  scene,
  overlay,
  index,
  stories,
  opensTour,
  kept,
  wasSaved,
  shared,
  tiles,
  cover,
  onNewWorld,
}: Props) {
  const mesh = useMemo(() => meshFromData(world.geography.mesh), [world]);
  const size = useMemo(() => ({ width: mesh.width, height: mesh.height }), [mesh]);
  const shown = useMapState(world, overlay, shared);
  const { map, year, state, view, wealthBy, style, only, pages, highlighted, flight } = shown;
  const look = lookOf(style, view === "land");
  // With the tile worker the scene's buffers are the worker's, but for its shores and rivers:
  // nothing here may draw from them.
  const drawTile = useMemo(() => {
    if (tiles) return undefined;
    const paper = createPaperPattern(document.createElement("canvas").getContext("2d")!);
    return (ctx: CanvasRenderingContext2D, key: TileKey): void =>
      renderTile(ctx, scene, size, key, paper, look);
  }, [scene, size, tiles, look]);

  const [opens] = useState(() => opensTour && !tourOff());
  const [isDrawn, setDrawn] = useState(false);
  const { at: tourAt, tour } = useTour(stories, overlay, shown, map, opens);
  const { years, yearStates } = map;
  const colouring = useMemo(
    () => viewColouring(view, world, overlay, state, wealthBy),
    [view, world, overlay, state, wealthBy],
  );
  // What the map has in colour of it: all, or what the reader chose in the legend.
  const coloured = useMemo(
    () => (only === null ? colouring : onlyEntry(colouring, only)),
    [colouring, only],
  );
  const drawOverlay = useMemo(
    () =>
      (ctx: CanvasRenderingContext2D, key: TileKey): boolean => {
        const dpr = window.devicePixelRatio || 1;
        return renderOverlayTile(ctx, overlay, world, state, key, dpr, coloured, style);
      },
    [overlay, world, state, coloured, style],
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
        // The other views name the same things.
        const names = view === "trade" || view === "land" ? view : "political";
        const key = `${state.year}/${level}/${dpr}/${step}/${names}`;
        const kept = placements.current.get(key);
        if (kept !== undefined) return kept;
        const placed = placeAt(world, overlay, state, level, dpr, scale, measure, names);
        placements.current.set(key, placed);
        if (placements.current.size > PLACEMENTS_KEPT) {
          placements.current.delete(placements.current.keys().next().value!);
        }
        return placed;
      },
    [world, overlay, state, size, measure, view],
  );
  // A realm's name slides only where its box stays off the other realms' land in the year shown.
  const labelInRealm = useMemo(
    () =>
      (realm: number, x: number, y: number): boolean | null => {
        const cell = mesh.cellAt(x, y);
        const province = cell < 0 ? -1 : (world.provinces.provinceOf[cell] ?? -1);
        const owner = province < 0 ? -1 : (state.provinceOwner[province] ?? -1);
        return owner < 0 ? null : owner === realm;
      },
    [mesh, world, state],
  );
  // What is drawn now, for what runs outside a render.
  const drawing = useRef({ drawOverlay, labels, labelInRealm, colouring, coloured, style, look });
  drawing.current = { drawOverlay, labels, labelInRealm, colouring, coloured, style, look };
  const camera = useRef<Camera | null>(null);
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

  // A click opens the nearest drawn settlement within reach, else the province, else the lake or
  // the water under it: the same settlement the hover panel names.
  const onPick = useCallback(
    (x: number, y: number) => {
      const at = camera.current?.scale;
      if (at === undefined) return;
      const dpr = window.devicePixelRatio || 1;
      const level = tileLevel(at, dpr, size);
      const { state, view } = map.now.current;
      const settlement = settlementNear(world, overlay, state, level, at, x, y, dpr);
      const landmark =
        settlement >= 0 ? -1 : landmarkNear(world, overlay, state, level, at, x, y, dpr, view);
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
      if (ref !== null) map.pick(ref, { x, y });
    },
    [mesh, world, overlay, size, map],
  );
  // How much of the map the panels cover, CSS px: the page takes the right side, or the bottom as
  // a sheet; the tour's card takes the left side or the bottom, whichever leaves more of the map.
  const inset = useCallback((): Inset => {
    const box = (selector: string): DOMRect | undefined =>
      screen.current?.querySelector(selector)?.getBoundingClientRect();
    const covered = { left: 0, top: 0, right: 0, bottom: 0 };
    const c = screen.current?.getBoundingClientRect();
    if (c === undefined) return covered;
    const page = box(".page-panel");
    if (page !== undefined) {
      if (page.width >= c.width - 1) covered.bottom = Math.max(0, c.bottom - page.top);
      else covered.right = Math.max(0, c.right - page.left);
    }
    const card = box(".tour-card");
    // Under a sheet the card is not shown, and covers nothing.
    if (card !== undefined && card.width > 0) {
      const width = c.width - covered.right;
      const under = Math.max(covered.bottom, c.bottom - (box(".bottom-bar")?.top ?? c.bottom));
      const beside = (width - (card.right - c.left)) * (c.height - under);
      if (beside >= width * (card.top - c.top)) {
        covered.left = card.right - c.left;
        covered.bottom = under;
      } else covered.bottom = Math.max(covered.bottom, c.bottom - card.top);
    }
    return covered;
  }, []);
  // The whole map, with its land beside the legend as far as there is room.
  const land = useMemo(() => landBounds(overlay), [overlay]);
  const home = useCallback(
    (vp: Viewport): Camera => {
      const legend = screen.current?.querySelector(".map-legend ul")?.getBoundingClientRect();
      const left = screen.current?.getBoundingClientRect().left ?? 0;
      if (legend === undefined) return fitCamera(size, vp);
      const inset = { left: legend.right - left + 2 * CONTROL_AIR, top: 0, right: 0, bottom: 0 };
      return asideCamera(size, vp, inset, land);
    },
    [size, land],
  );
  const {
    shown: planShown,
    plan,
    ...plans
  } = usePlan({
    ...{ world, waters: scene.waters, overlay, size, map, flight, kept, camera, screen, inset },
    shared: shared?.plan,
  });
  const planOf = planShown?.settlement;
  const mapFlight = useMemo(() => {
    if (flight === null) return null;
    if (!("bounds" in flight)) return { ...flight, inset };
    // What is shown whole keeps clear of the timeline, too.
    const clear = (): Inset => {
      const covered = inset();
      const bar = screen.current?.querySelector(".bottom-bar")?.getBoundingClientRect();
      const under = (screen.current?.getBoundingClientRect().bottom ?? 0) - (bar?.top ?? Infinity);
      return { ...covered, bottom: Math.max(covered.bottom, under) };
    };
    return { ...flight, inset: clear };
  }, [flight, inset]);
  const timeline = useRef<TimelineHandle>(null);
  // The years play as fast as they are drawn: on the map, or on the plan that covers it.
  const drawnYear = useRef(-1);
  const { isPlaying, toggle } = usePlay(map, year, () => {
    const sheet = plan.stage.current?.view();
    return sheet?.isOpen === true ? sheet.isSharp : drawnYear.current === map.now.current.year;
  });
  const onPlay = useCallback(() => {
    tour.takenOver();
    toggle();
  }, [tour, toggle]);
  const reader = useMemo<Reader>(
    () => ({
      open: (ref) => map.open(ref, true),
      hover: map.hover,
      unhover: map.unhover,
      goToYear: map.jumpToYear,
      show: (ref) =>
        map.show(highlightOf(world, overlay, yearStates, ref, map.now.current.year).bounds),
      // The year and the colours are read as the chip is drawn: the reader itself stays the same
      // object across years.
      chip: (ref) => {
        const { colouring, style } = drawing.current;
        const colour = chipColour(overlay, map.now.current.state, ref, colouring);
        return colour === null ? null : onMap(colour, colouring.kind, style);
      },
    }),
    // A new view or style makes a new reader, so every chip in text takes its colour.
    [map, world, overlay, yearStates, view, wealthBy, style],
  );
  // Only the scale and the hovered cell are state, so panning alone re-renders nothing here.
  const [scale, setScale] = useState<number | null>(null);
  const legend = useMemo(
    () => legendOf(colouring, world, state, only),
    [colouring, world, state, only],
  );
  const [isLegendOpen, setLegendOpen] = useState(legendStartsOpen);
  // The key to the signs opens in the place of the legend, which comes back when it is folded.
  const [isKeyOpen, setKeyOpen] = useState(false);
  const [pointedSign, setPointedSign] = useState<string | null>(null);
  const [keptSign, setKeptSign] = useState<string | null>(null);
  const [pointed, setPointed] = useState<Pointed | null>(null);
  const point = useCallback(
    (at: Pointed | null) => setPointed((was) => (samePointed(was, at) ? was : at)),
    [],
  );
  // What the reader points at in the legend, while the year has it. What is alone in colour
  // stands out by itself: it is shown as it will stay.
  const pointedNow =
    pointed !== null &&
    (pointed.good !== null || pointed.id !== only) &&
    legend.entries.some((e) => e.id === pointed.id)
      ? pointed
      : null;
  const level = scale === null ? 0 : tileLevel(scale, window.devicePixelRatio || 1, size);
  // The tour has the map for its story, and the key is not shown.
  const hasSigns = tourAt === null && (isKeyOpen || keptSign !== null);
  const signs = useMemo(
    () =>
      hasSigns
        ? signsOf(world, overlay, state, colouring, style, level, window.devicePixelRatio || 1)
        : [],
    [hasSigns, world, overlay, state, colouring, style, level],
  );
  const litSign = signs.find((s) => s.id === (pointedSign ?? keptSign)) ?? null;
  // What is lit, drawn each frame; the test hook reads the names drawn last.
  const highlightDrawn = useRef<readonly LitName[]>([]);
  const subject = openPage(pages);
  const subjectKey = refKey(subject);
  // The events of the open page, or of the plan, marked on the timeline in the order of their years.
  const marks = useMemo((): TimelineMark[] => {
    const events = world.society.history.events;
    const of = planOf === undefined ? null : { kind: "settlement" as const, id: planOf };
    const ref = subject ?? of;
    return (ref === null ? [] : subjectEvents(index, ref))
      .map((event) => ({ year: events.year(event), event }))
      .sort((a, b) => a.year - b.year || a.event - b.event);
    // The key stands for the subject, which a new history may hold as a new object.
  }, [world, index, subjectKey, planOf]);
  const tellEvent = useCallback(
    (id: number) => describePlain(world, world.society.history.events.get(id)!),
    [world],
  );
  // The open page's subject is followed through the years, or else the tour's story stands out.
  const lit = subject ?? tourAt?.story.subject ?? null;
  const pointedKey =
    pointedNow === null ? "" : `${pointedNow.id}:${refKey(pointedNow.good)}:${view}:${style}`;
  const signKey = litSign === null ? "" : `${litSign.id}:${level}:${view}:${style}`;
  const highlightKey = `${refKey(highlighted)}|${refKey(subject)}|${refKey(lit)}|${year}|${only}|${pointedKey}|${signKey}`;
  const drawHighlights = useCallback(
    (ctx: CanvasRenderingContext2D, camera: Camera, vp: Viewport, family: string): LitNames => {
      if (pointedNow !== null) {
        const { id, colour, good } = pointedNow;
        const light =
          good === null
            ? lightOf(world, overlay, state, colouring, id, colour)
            : lightOfGood(highlightOf(world, overlay, yearStates, good, year), colour);
        const isFilled = style === "painted" && only === null && good === null;
        drawLight(ctx, light, overlay, camera, vp, view, style, isFilled);
      } else if (litSign?.places) drawSign(ctx, litSign.places(), overlay, camera, vp, style);
      const items: DrawnHighlight[] = [];
      if (lit !== null && refKey(lit) !== refKey(highlighted)) {
        const highlight = highlightOf(world, overlay, yearStates, lit, year);
        items.push({ highlight, strength: subject === null ? "story" : "follow" });
      }
      // The light of the legend is all there is to see of what it names.
      if (highlighted !== null && pointed === null) {
        const highlight = highlightOf(world, overlay, yearStates, highlighted, year);
        items.push({ highlight, strength: "hover" });
      }
      drawMarks(ctx, items, overlay, camera, vp);
      const names = litNames(items, camera, vp, inset());
      highlightDrawn.current = names;
      return {
        of: names.map((n) => n.ref),
        boxes: boxesOf(ctx, names, family),
        draw: () => drawLitNames(ctx, names, family),
      };
    },
    // The key stands for the subject and for what is pointed at, new objects on every render.
    [world, overlay, state, colouring, yearStates, highlightKey, inset],
  );
  // Escape brings every colour and sign back, when nothing that is open has a use for the key.
  const isTour = tourAt !== null;
  useEffect(() => {
    if ((only === null && keptSign === null) || isTour || planShown !== null) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (keptSign !== null) setKeptSign(null);
      else map.showOnly(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [only, keptSign, isTour, planShown, map]);
  const cardFor = useCallback(
    (ref: EntityRef) => cardText(world, index, state, ref),
    [world, index, state],
  );
  const closePage = useCallback(() => map.closePage(), [map]);
  const pageOpen = openPage(pages) !== null;
  useEffect(() => {
    // The whole hook, and what it needs, is behind the constant, so production builds drop it.
    if (!TEST_HOOK) return;
    return installTestHook(
      mapTestHook({
        world,
        overlay,
        size,
        map,
        tiles: tiles ?? null,
        drawTile,
        measure,
        labelExclusions,
        drawing,
        camera,
        highlightDrawn,
        applications,
        plan,
      }),
    );
  }, [world, overlay, size, map, tiles, drawTile, measure, labelExclusions, plan]);

  const onCameraChange = useCallback(
    (c: Camera) => {
      camera.current = c;
      setScale(c.scale);
      map.cameraReady();
    },
    [map],
  );

  // The address bar shows a link to this world, year and page: at once, then 300 ms after the
  // year or the page last changed, so a drag along the timeline does not rewrite it every frame.
  const addressWritten = useRef(false);
  useEffect(() => {
    const hash = encodeView(viewOf(world, map.now.current, planOf));
    if (!addressWritten.current) {
      addressWritten.current = true;
      showInAddress(hash);
      return;
    }
    const timer = window.setTimeout(() => showInAddress(hash), 300);
    return () => window.clearTimeout(timer);
  }, [world, map, year, pages, view, wealthBy, style, planOf]);

  // A link to a world that another version made, and that was not kept here: say so until dismissed.
  const [notice, setNotice] = useState(
    shared !== undefined && shared.version !== world.generatorVersion ? shared.version : null,
  );
  const saving = useSave(world, kept, wasSaved);

  // Copy link: the address of what is shown now, confirmed (or not) in a live region.
  /** What came of Copy link: its button says so for a while, or a notice when it did not work. */
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const copyTimer = useRef(0);
  const copyButton = useRef<HTMLButtonElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  useEffect(() => () => window.clearTimeout(copyTimer.current), []);
  const copyLink = useCallback(() => {
    showInAddress(encodeView(viewOf(world, map.now.current, planOf)));
    const say = (answer: "yes" | "no"): void => {
      setCopied(answer);
      window.clearTimeout(copyTimer.current);
      if (answer === "yes") copyTimer.current = window.setTimeout(() => setCopied(null), 3000);
    };
    const failed = (): void => say("no");
    // navigator.clipboard is missing outside a secure context.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (clipboard === undefined) failed();
    else clipboard.writeText(window.location.href).then(() => say("yes"), failed);
  }, [world, map, planOf]);

  // What is under the pointer: the cell, and the settlement whose drawn symbol is within reach.
  // Both are re-read when the pointer moves, the camera moves under it or the year changes, and
  // the state only changes when one of them does.
  const pointerKm = useRef<{ x: number; y: number } | null>(null);
  const [hover, setHover] = useState({ cell: -1, settlement: -1, landmark: -1 });
  const readHover = useCallback(() => {
    const p = pointerKm.current;
    const at = camera.current?.scale;
    const next = { cell: -1, settlement: -1, landmark: -1 };
    if (p !== null) {
      next.cell = mesh.cellAt(p.x, p.y);
      if (at !== undefined) {
        const dpr = window.devicePixelRatio || 1;
        const level = tileLevel(at, dpr, size);
        const { state, view } = map.now.current;
        next.settlement = settlementNear(world, overlay, state, level, at, p.x, p.y, dpr);
        next.landmark = landmarkNear(world, overlay, state, level, at, p.x, p.y, dpr, view);
      }
      // What stands on the shore may be drawn over the cell beside its own; a canal is no one spot.
      const { settlements, landmarks } = world.society.history;
      const work = landmarks[next.landmark];
      const under = settlements[next.settlement] ?? (work?.course.length === 0 ? work : undefined);
      if (under !== undefined) next.cell = under.cell;
    }
    setHover((was) =>
      was.cell === next.cell && was.settlement === next.settlement && was.landmark === next.landmark
        ? was
        : next,
    );
  }, [mesh, world, overlay, size, map]);
  const onHover = useCallback(
    (x: number, y: number) => {
      pointerKm.current = Number.isNaN(x) ? null : { x, y };
      readHover();
    },
    [readHover],
  );
  // In a layout effect, so a year change never shows a settlement that year has thinned away.
  useLayoutEffect(readHover, [state, readHover]);

  // The entry of the legend that the land under the pointer comes under.
  const regionUnder = regionAt(world, view, hover.cell);
  const groupUnder = regionUnder < 0 ? -1 : colouring.groupOf(regionUnder);
  const entryUnder = groupUnder >= 0 ? colouring.entryOf(groupUnder) : null;

  const bar = scale === null ? null : scaleBar(scale);
  const card = hoverCard(world, state, colouring, hover);

  return (
    <CardReader base={reader} text={cardFor}>
      <main
        className={`map-screen${pageOpen ? " page-open" : ""}${tourAt === null ? "" : " tour-open"}${plans.isCovered ? " plan-covers" : ""}`}
        ref={screen}
      >
        <MapView
          world={size}
          {...(drawTile ? { drawTile } : {})}
          tileSource={tiles ?? null}
          look={look}
          drawOverlay={drawOverlay}
          onTypeYear={() => timeline.current?.typeYear()}
          onPlay={onPlay}
          onDigit={(d) => {
            const picked = MAP_VIEWS[d - 1];
            if (picked !== undefined) map.setView(picked.kind);
          }}
          onOtherStyle={() => map.setStyle(style === "painted" ? "classic" : "painted")}
          labels={labels}
          labelExclusions={labelExclusions}
          labelRedrawKey={`${pageOpen}|${tourAt?.stop}`}
          labelInRealm={labelInRealm}
          onHover={onHover}
          // While a plan is on its way a tap opens nothing: on a phone the page would lie over it.
          onPick={planShown === null ? onPick : undefined}
          onZoomPast={plan.zoomPast}
          hidden={plans.isCovered}
          flyTo={mapFlight}
          home={home}
          onLanded={() => {
            tour.landed();
            plan.mapRests();
          }}
          onTakenOver={(wasFlying) => {
            tour.takenOver();
            // A press before the map has set off does not keep it from getting there.
            if (wasFlying) plan.mapRests();
          }}
          onDrawn={() => {
            setDrawn(true);
            drawnYear.current = year;
            tour.drawn(year);
          }}
          onCameraChange={onCameraChange}
          drawHighlights={drawHighlights}
          highlightKey={highlightKey}
        />
        {cover && (
          <Cover
            picture={cover}
            isDrawn={isDrawn}
            aside={() => {
              const at = camera.current;
              return at === null ? 0 : (size.width / 2 - at.centerX) * at.scale;
            }}
          />
        )}
        {planShown !== null && (
          <PlanView
            key={planShown.settlement}
            world={world}
            state={state}
            settlement={planShown.settlement}
            leaves={planShown.leaves}
            plan={plan}
            style={style}
            onTypeYear={() => timeline.current?.typeYear()}
            onPlay={onPlay}
          />
        )}
        <ViewSwitcher view={view} onView={map.setView} style={style} onStyle={map.setStyle}>
          <Legend
            key={view}
            title={LEGEND_TITLES[view]}
            legend={legend}
            only={only}
            under={entryUnder}
            areLines={view === "trade"}
            shown={(colour) => onMap(colour, view, style)}
            isOpen={isLegendOpen && !isKeyOpen}
            onOpen={(isOpen) => {
              setLegendOpen(isOpen);
              setKeyOpen(false);
            }}
            onPoint={point}
            onOnly={(entry) => {
              map.showOnly(entry);
              if (entry !== null && isNarrow()) setLegendOpen(false);
            }}
          >
            {view === "wealth" && (
              <RadioRow
                label="Wealth"
                className="legend-switch"
                options={WEALTH_BY}
                value={wealthBy}
                onChange={map.setWealthBy}
              />
            )}
          </Legend>
          <SignKey
            signs={signs}
            hasMore={hasMoreSigns(level)}
            kept={keptSign}
            isOpen={isKeyOpen}
            onOpen={(isOpen) => {
              setKeyOpen(isOpen);
              if (isOpen && isNarrow()) setLegendOpen(false);
            }}
            onPoint={setPointedSign}
            onKeep={(sign) => {
              setKeptSign(sign);
              if (sign !== null && isNarrow()) setKeyOpen(false);
            }}
          />
        </ViewSwitcher>
        <div className="map-top">
          <button type="button" className="quiet" onClick={onNewWorld}>
            New world
          </button>
          <Search world={world} index={index} year={year} onOpen={plan.leave} />
          <button
            type="button"
            className="quiet"
            onClick={() => map.open({ kind: "world", id: 0 }, true)}
          >
            Records
          </button>
        </div>
        <div className="hover-panel hover-sizer" aria-hidden="true">
          <p className="hover-title">&nbsp;</p>
          <dl>
            {Array.from({ length: HOVER_ROWS_MAX }, (_, i) => (
              <div key={i} className={i < HOVER_ROWS_SHORT ? undefined : "is-more"}>
                <dt>&nbsp;</dt>
              </div>
            ))}
          </dl>
        </div>
        {card !== null && planShown === null && (
          <div className="hover-panel" role="group" aria-label="Cell details">
            {card.isProvince ? (
              <p className="hover-title">
                {card.title} <span>province</span>
              </p>
            ) : (
              <p className="hover-title is-plain">{card.title}</p>
            )}
            <dl>
              {card.rows.map(({ label, value, colour, isMore }) => (
                <div key={label} className={isMore ? "is-more" : colour && "is-lead"}>
                  <dt>
                    {colour !== undefined && (
                      <span
                        className="chip"
                        aria-hidden="true"
                        style={{ backgroundColor: onMap(colour, view, style) }}
                      />
                    )}
                    {label}
                  </dt>
                  <dd title={value}>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
        {bar !== null && planShown === null && (
          <div className="scale-bar" role="group" aria-label="Scale">
            <span className="scale-label">{bar.label}</span>
            <span className="scale-line" style={{ width: `${bar.px}px` }} aria-hidden="true" />
          </div>
        )}
        <div className="bottom-bar">
          <div className="notices">
            {notice !== null && (
              <Notice
                role="status"
                onDismiss={() => {
                  setNotice(null);
                  canvasInView()?.focus();
                }}
              >
                This link was made with version {notice}. This is version {world.generatorVersion},
                so the world may not be the same.
              </Notice>
            )}
            {plans.problem !== null && (
              <Notice role="alert" onDismiss={plans.dismiss}>
                {plans.problem}
              </Notice>
            )}
            {saving.problem !== null && (
              <Notice
                role="alert"
                onDismiss={() => {
                  saving.dismiss();
                  saveButton.current?.focus();
                }}
              >
                {saving.problem}
              </Notice>
            )}
            {copied === "no" && (
              <Notice
                role="alert"
                onDismiss={() => {
                  setCopied(null);
                  copyButton.current?.focus();
                }}
              >
                The link could not be copied. You can still copy it from the address bar.
              </Notice>
            )}
          </div>
          <Timeline
            ref={timeline}
            years={years}
            year={year}
            onYearTyped={map.jumpToYear}
            marks={marks}
            tellEvent={tellEvent}
            onMark={map.jumpToYear}
            isPlaying={isPlaying}
            onPlay={onPlay}
            onYear={(y) => {
              if (TEST_HOOK) applications.current++;
              map.setYear(y);
            }}
          />
          <div className="seed-row">
            <p className="seed-chip">
              Seed "{world.settings.seed}" · {world.settings.size}
              {chosenText(recipeOf(world).chosen).map((said) => ` · ${said}`)} · v
              {world.generatorVersion}
            </p>
            <button ref={copyButton} type="button" className="quiet copy" onClick={copyLink}>
              {copied === "yes" ? "Copied" : "Copy link"}
            </button>
            {/* Not `disabled` once saved: that would take the focus from it. */}
            <button
              ref={saveButton}
              type="button"
              className="quiet save"
              title="Keep this world in this browser"
              aria-disabled={saving.state !== "unsaved"}
              onClick={() => {
                if (saving.state === "unsaved") saving.save();
              }}
            >
              {{ unsaved: "Save", saving: "Saving", saved: "Saved" }[saving.state]}
            </button>
            <span className="visually-hidden" role="status">
              {copied === "yes" ? "Link copied" : ""}
            </span>
            <span className="visually-hidden" role="status">
              {saving.state === "saved" ? "This world is saved" : ""}
            </span>
          </div>
        </div>
        <Compass />
        <Shortcuts />
        {tourAt !== null && <TourCard world={world} at={tourAt} year={year} tour={tour} />}
        <PagePanel
          world={world}
          index={index}
          stories={stories}
          onStory={tour.open}
          planOf={planOf ?? null}
          plan={plan}
          style={style}
          state={state}
          history={pages}
          onBack={map.back}
          onForward={map.forward}
          onClose={closePage}
        />
      </main>
    </CardReader>
  );
}
