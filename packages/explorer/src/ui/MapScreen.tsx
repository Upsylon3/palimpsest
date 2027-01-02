import { describePlain, type EntityRef, type World, type YearState } from "@palimpsest/core";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Inset } from "../map/camera.js";
import { LEGEND_TITLES, legendOf } from "../map/overlay/legend.js";
import { huesOf } from "../map/overlay/overlay-scene.js";
import { hasMoreSigns, signsOf } from "../map/overlay/signs.js";
import { MAP_VIEWS, onlyEntry, onMap, regionAt, viewColouring } from "../map/overlay/views.js";
import { tileLevel } from "../map/tiles.js";
import { startPlanWorker } from "../plan/plan-client.js";
import { TEST_HOOK } from "../test-hook.js";
import { recipeOf } from "../saves/kept-world.js";
import { createShelf } from "../sheets/sheet-client.js";
import type { Kept } from "../worker/client.js";
import { canvasInView } from "./canvas-in-view.js";
import { Compass, pointNorth } from "./Compass.js";
import { FlatStage } from "./FlatStage.js";
import { Notice } from "./Notice.js";
import { PagePanel } from "./PagePanel.js";
import { CardReader } from "./HoverCard.js";
import { useReadAhead } from "./pages/ahead.js";
import { cardText } from "./pages/card.js";
import { chipColour } from "./chips.js";
import { Legend, samePointed, type Pointed } from "./Legend.js";
import { RadioRow } from "./RadioRow.js";
import { Shortcuts } from "./Shortcuts.js";
import { ViewSwitcher } from "./ViewSwitcher.js";
import type { Reader } from "./reader.js";
import { Search } from "./Search.js";
import { SignKey } from "./SignKey.js";
import { openPage } from "./pages/page-history.js";
import { placeOf } from "./pages/place-of.js";
import { PlanetStage, type Wait } from "./PlanetStage.js";
import { PlanView } from "./plan/PlanView.js";
import { usePlan } from "./plan/use-plan.js";
import { Timeline, type TimelineHandle } from "./Timeline.js";
import type { TimelineMark } from "./timeline-scale.js";
import { subjectEvents } from "./pages/subject-events.js";
import {
  HOVER_ROWS_MAX,
  HOVER_ROWS_SHORT,
  hoverCard,
  NOTHING_UNDER,
  scaleBar,
  type Hover,
} from "./map-info.js";
import { chosenText } from "./settings-text.js";
import { encodeView, showInAddress, type SharedView } from "./share.js";
import type { WealthMeasure } from "../state/province-figures.js";
import { refKey } from "./refs.js";
import type { FlatView, Ground, Lit, Ready, StageProps } from "./stage.js";
import { TourCard } from "./tour/TourCard.js";
import { useTour } from "./tour/use-tour.js";
import { useMapState, type MapShown } from "./use-map-state.js";
import { usePlay } from "./use-play.js";
import { useSave } from "./use-save.js";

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
  /** The world and all that its map or its globe is drawn from. */
  made: Ready;
  /** Whether the map opens with the tour of the stories, as it does for a world new to the reader. */
  opensTour: boolean;
  /** The world's entry among the kept worlds, once it has been stored. */
  kept: Promise<Kept | null>;
  /** Whether it was already saved when it was opened. */
  wasSaved: boolean;
  /** The view a shared link asked for: its year and page are shown first. */
  shared?: SharedView;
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
  world: World,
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
 * The finished world: the atlas map or the globe with a scale bar, a compass, a hover panel, the
 * timeline, New world and, once something is clicked, the page panel.
 */
export function MapScreen(props: Props) {
  const { made, opensTour, kept, wasSaved, shared, cover, onNewWorld } = props;
  const { world, index, stories } = made;
  const overlay = made.shape === "flat" ? made.overlay : null;
  const hues = useMemo(
    () => (made.shape === "flat" ? made.overlay : huesOf(made.world, made.tints)),
    [made],
  );
  /** What the map in view is drawn from: a planet has one while a sheet is open. */
  const [sheet, setSheet] = useState<Ground | null>(null);
  const ground = made.shape === "flat" ? made : sheet;
  const [wait, setWait] = useState<Wait>(null);
  const compass = useRef<SVGSVGElement>(null);
  const onNorth = useCallback((by: number) => pointNorth(compass.current, by), []);
  const whereIs = useCallback(
    (ref: EntityRef, state: YearState) => placeOf(world, overlay, ref, state),
    [world, overlay],
  );
  const shown = useMapState(world, whereIs, shared);
  const { map, year, state, view, wealthBy, style, only, pages, highlighted, flight } = shown;

  const [opens] = useState(() => opensTour && !tourOff());
  const { at: tourAt, tour } = useTour(stories, shown, map, opens);
  const colouring = useMemo(
    () => viewColouring(view, world, hues, state, wealthBy),
    [view, world, hues, state, wealthBy],
  );
  // What the map has in colour of it: all, or what the reader chose in the legend.
  const coloured = useMemo(
    () => (only === null ? colouring : onlyEntry(colouring, only)),
    [colouring, only],
  );
  // The colours now, for what runs outside a render.
  const colours = useRef({ colouring, style });
  colours.current = { colouring, style };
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
  useReadAhead(world);
  /** The sheets of a planet's lands, for its globe and for the plans of its towns. */
  const shelf = useMemo(
    () => (made.shape === "flat" ? null : createShelf(made, hues, () => map.now.current.state)),
    [made, hues, map],
  );
  /** The flat map in view, for the plans of its towns. */
  const flat = useRef<FlatView | null>(null);
  const startPlans = useCallback(
    () =>
      startPlanWorker(
        made.shape === "flat"
          ? { world: made.world, waters: made.scene.waters }
          : { world: made.world, atlas: made.atlas, sheet: shelf!.sheet },
        kept,
      ),
    [made, shelf, kept],
  );
  const {
    shown: planShown,
    plan,
    ...plans
  } = usePlan({
    ...{ world, flat, map, flight, screen, inset },
    ...{ shared: shared?.plan, start: startPlans },
  });
  const planOf = planShown?.settlement;
  const stageFlight = useMemo((): StageProps["flight"] => {
    if (flight === null) return null;
    if (!("whole" in flight)) return { ...flight, inset };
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
      show: map.show,
      // The year and the colours are read as the chip is drawn: the reader itself stays the same
      // object across years.
      chip: (ref) => {
        const { colouring, style } = colours.current;
        const colour = chipColour(hues, map.now.current.state, ref, colouring);
        return colour === null ? null : onMap(colour, colouring.kind, style);
      },
    }),
    // A new view or style makes a new reader, so every chip in text takes its colour.
    [map, hues, view, wealthBy, style],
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
  const dpr = window.devicePixelRatio || 1;
  const level =
    scale === null || ground === null ? 0 : tileLevel(scale, dpr, ground.world.geography.mesh);
  // The tour has the map for its story, and the key is not shown.
  const hasSigns = tourAt === null && (isKeyOpen || keptSign !== null);
  const signs = useMemo(
    () =>
      hasSigns && ground !== null
        ? signsOf(ground.world, ground.overlay, state, colouring, style, level, dpr)
        : [],
    [hasSigns, ground, state, colouring, style, level, dpr],
  );
  const litSign = signs.find((s) => s.id === (pointedSign ?? keptSign)) ?? null;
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
  // The open page's subject is followed through the years, or else the tour's story stands out. The
  // light of the legend is all there is to see of what it names.
  const followed = subject ?? tourAt?.story.subject ?? null;
  const isNamed = refKey(followed) === refKey(highlighted);
  const lit: Lit = {
    subject: isNamed ? null : followed,
    isStory: subject === null,
    named: pointed === null ? highlighted : null,
    entry: pointedNow,
    sign: litSign,
  };
  const litKey = [
    ...[refKey(lit.subject), lit.isStory, refKey(lit.named)],
    ...(pointedNow === null ? [""] : [pointedNow.id, pointedNow.colour, refKey(pointedNow.good)]),
    litSign === null ? "" : `${litSign.id}:${level}`,
  ].join("|");
  // Its parts are new objects on every render: the key stands for them.
  const litNow = useMemo(() => lit, [litKey, signs]);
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

  // What is under the pointer: it changes only when one of the three does.
  const [hover, setHover] = useState(NOTHING_UNDER);
  const onHover = useCallback(
    (next: Hover) =>
      setHover((was) =>
        was.cell === next.cell &&
        was.settlement === next.settlement &&
        was.landmark === next.landmark
          ? was
          : next,
      ),
    [],
  );

  // The entry of the legend that the land under the pointer comes under.
  const regionUnder = regionAt(world, view, hover.cell);
  const groupUnder = regionUnder < 0 ? -1 : colouring.groupOf(regionUnder);
  const entryUnder = groupUnder >= 0 ? colouring.entryOf(groupUnder) : null;

  const bar = scale === null ? null : scaleBar(scale);
  const card = hoverCard(world, state, colouring, hover);
  const stage: StageProps = {
    ...{ shown, map, flight: stageFlight, colouring, coloured, lit: litNow, isPlaying },
    ...{ screen, inset, labelExclusions, plan, flat, applications },
    cover: cover ?? null,
    controlsKey: `${pageOpen}|${tourAt?.stop}`,
    isCovered: plans.isCovered,
    // While a plan is on its way a tap opens nothing: on a phone the page would lie over it.
    opensPages: planShown === null,
    keys: {
      onTypeYear: () => timeline.current?.typeYear(),
      onPlay,
      onDigit: (d) => {
        const picked = MAP_VIEWS[d - 1];
        if (picked !== undefined) map.setView(picked.kind);
      },
      onOtherStyle: () => map.setStyle(style === "painted" ? "classic" : "painted"),
    },
    onScale: setScale,
    onHover,
    onLanded: () => {
      tour.landed();
      plan.mapRests();
    },
    onTakenOver: (wasFlying) => {
      tour.takenOver();
      // A press before the map has set off does not keep it from getting there.
      if (wasFlying) plan.mapRests();
    },
    onDrawn: (year) => {
      drawnYear.current = year;
      tour.drawn(year);
    },
  };

  return (
    <CardReader base={reader} text={cardFor}>
      <main
        className={`map-screen${pageOpen ? " page-open" : ""}${tourAt === null ? "" : " tour-open"}${plans.isCovered ? " plan-covers" : ""}`}
        ref={screen}
      >
        {made.shape === "flat" ? (
          <FlatStage ground={made} {...stage} />
        ) : (
          <PlanetStage
            {...{ made, shelf: shelf!, onNorth }}
            {...stage}
            onSheet={setSheet}
            onWait={setWait}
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
          {ground !== null && (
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
          )}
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
            {wait === "drawing" && planShown === null && (
              <div className="notice is-passing" role="status">
                <p>Drawing the map of this land</p>
              </div>
            )}
            {wait === "failed" && (
              <Notice role="alert" onDismiss={() => setWait(null)}>
                The map of this land could not be drawn. Reload the page and try again.
              </Notice>
            )}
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
            years={map.years}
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
        <Compass {...(made.shape === "flat" ? {} : { turns: compass })} />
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
