import type { EntityRef, Place, World, YearState } from "@palimpsest/core";
import { useMemo, useRef, useState } from "react";
import type { Camera } from "../map/camera.js";
import type { MapViewKind } from "../map/overlay/views.js";
import type { MapStyle } from "../map/style.js";
import type { WealthMeasure } from "../state/province-figures.js";
import { createYearStates, type YearStates } from "../state/year-state.js";
import { keepStyle, styleToOpen } from "./kept-style.js";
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
import { nextHighlight } from "./reader.js";
import { refKey } from "./refs.js";
import { pageExists, type SharedView } from "./share.js";

/**
 * Where the reader is taken. It says what is looked for; whatever shows the world knows the way
 * there: to a place, as close as the map is; to the sign of a settlement, as close as it gets; to
 * the whole of a thing, of some provinces or (null) of the world; only as far as it takes to have a
 * place, or what is in the middle (null), clear of the panels; back by as much as the map made way
 * for a panel that is gone; or, at once, to a view it had.
 */
export type Goal =
  | { at: Place }
  | { sign: number }
  | { whole: Whole | null }
  | { clear: Place | null }
  | { comesBack: true }
  | { camera: Camera };

/** A thing that is to be seen whole, or some provinces. */
export type Whole = EntityRef | readonly number[];

/** A new key is a new request. */
export type Flight = { key: number } & Goal;

/** What the map shows. */
export interface MapShown {
  /** The present until the timeline (or a test) says otherwise. */
  year: number;
  state: YearState;
  /** What colours the land. */
  view: MapViewKind;
  /** What the wealth view goes by. */
  wealthBy: WealthMeasure;
  /** How the map is drawn. */
  style: MapStyle;
  /** The entry of the view's legend that alone has its colour, or null when all have theirs. */
  only: number | null;
  /** The pages a click or a link opened, as a history. */
  pages: PageHistory;
  /** What a name in text points at, while the pointer or the focus is on it. */
  highlighted: EntityRef | null;
}

/** What changes the map. It stays the same object for one world. */
export interface MapControls {
  /** The present: years run from 0 to this. */
  years: number;
  /** A year's state, built once and kept (the 8 latest years), so a drag that revisits a year costs nothing. */
  yearStates: YearStates;
  /** What the map shows now, for what runs outside a render. */
  now: { readonly current: MapShown };
  setYear(year: number): void;
  /** Moves to a year by a link or by typing it: the page history records the jump, with the page. */
  jumpToYear(year: number): void;
  /** Colours the land by a view, all of it. */
  setView(view: MapViewKind): void;
  /** Has the wealth view go by what each person has, or by what all of them have. */
  setWealthBy(measure: WealthMeasure): void;
  /** Leaves its colour to one entry of the view's legend, through the years, or to all (null). */
  showOnly(entry: number | null): void;
  /** Draws the map in a style from now on, and opens the worlds to come in it. */
  setStyle(style: MapStyle): void;
  /** Opens a page; with `pan`, the map also goes to its place. */
  open(ref: EntityRef, pan: boolean): void;
  /** Opens the page of what the reader picked at a place, which stays in sight. */
  pick(ref: EntityRef, at: Place): void;
  back(): void;
  forward(): void;
  /** Flies to a thing or to some provinces and zooms to fit the whole; null is the whole map. */
  show(whole: Whole | null): void;
  /** Flies to the sign of a settlement, as close as the map gets to it. */
  approach(settlement: number): void;
  /** Is back at a view the map had. */
  goBackTo(camera: Camera): void;
  /** The town's plan of `but` is gone: pans to the place of the page that is open, unless it is that. */
  backFrom(but: EntityRef): void;
  /** Closes the page, and has the map come back from where it made way for it, unless it `stays`. */
  closePage(stays?: boolean): void;
  /** The map has a camera: it goes to the page a shared link opened. */
  cameraReady(): void;
  hover(ref: EntityRef): void;
  unhover(ref: EntityRef): void;
}

/**
 * What the map of `world` shows (the year, the view and its style, the open page, what is lit) and
 * what changes it, starting from the view a shared link asked for. `whereIs` tells where a thing is
 * in a year's state, null when it is no place.
 */
export function useMapState(
  world: World,
  whereIs: (ref: EntityRef, state: YearState) => Place | null,
  shared: SharedView | undefined,
): MapShown & { flight: Flight | null; map: MapControls } {
  const years = world.society.history.years;
  const [year, setYear] = useState(() => Math.min(years, shared?.year ?? years));
  const yearStates = useMemo(() => createYearStates(world), [world]);
  const state = useMemo(() => yearStates(year), [yearStates, year]);
  const [view, setView] = useState<MapViewKind>(() => shared?.view ?? "political");
  const [wealthBy, setWealthBy] = useState<WealthMeasure>(() => shared?.wealth ?? "person");
  const [style, setStyle] = useState<MapStyle>(() => styleToOpen(shared));
  const [only, showOnly] = useState<number | null>(null);
  // A shared link's page opens at once; the map pans to it once it has a camera.
  const [sharedPage] = useState(() =>
    shared?.page !== undefined && pageExists(world, shared.page) ? shared.page : null,
  );
  const pending = useRef(sharedPage);
  const [pages, setPages] = useState<PageHistory>(() =>
    sharedPage === null ? NO_PAGES : visit(NO_PAGES, sharedPage),
  );
  const [flight, setFlight] = useState<Flight | null>(null);
  const [highlighted, setHighlighted] = useState<EntityRef | null>(null);

  const shown: MapShown = { year, state, view, wealthBy, style, only, pages, highlighted };
  const now = useRef(shown);
  now.current = shown;

  const map = useMemo<MapControls>(() => {
    const within = (y: number): number => Math.min(years, Math.max(0, Math.round(y)));
    const fly = (to: Goal): void => setFlight((was) => ({ ...to, key: (was?.key ?? 0) + 1 }));
    const flyToPlace = (ref: EntityRef | null): boolean => {
      const at = ref === null ? null : whereIs(ref, now.current.state);
      if (at !== null) fly({ at });
      return at !== null;
    };
    const go = (next: PageHistory, pan: boolean): void => {
      setPages(next);
      // The first page to open would hide what the reader was looking at, if it is a sheet.
      const wasOpen = openPage(now.current.pages) !== null;
      if (pan && !flyToPlace(openPage(next)) && !wasOpen) fly({ clear: null });
    };
    // Back and Forward come to a stop: its page, and the year it sets when it is either side of a
    // jump. The map flies only when the page changes.
    const step = (next: PageHistory): void => {
      const to = stopYear(next);
      if (to !== null) setYear(within(to));
      const page = openPage(next);
      go(next, page !== null && refKey(openPage(now.current.pages)) !== refKey(page));
    };
    return {
      years,
      yearStates,
      now,
      setYear: (y) => setYear(within(y)),
      jumpToYear: (y) => {
        setPages(jumpYear(now.current.pages, now.current.year, within(y)));
        setYear(within(y));
      },
      setView: (to) => {
        setView(to);
        showOnly(null);
      },
      setWealthBy,
      showOnly,
      setStyle: (to) => {
        keepStyle(to);
        setStyle(to);
      },
      open: (ref, pan) => go(visit(now.current.pages, ref), pan),
      pick: (ref, at) => {
        go(visit(now.current.pages, ref), false);
        fly({ clear: at });
      },
      back: () => step(back(now.current.pages)),
      forward: () => step(forward(now.current.pages)),
      show: (whole) => fly({ whole }),
      approach: (sign) => fly({ sign }),
      goBackTo: (camera) => fly({ camera }),
      backFrom: (but) => {
        const page = openPage(now.current.pages);
        // The plan may have closed a page.
        if (page === null) fly({ comesBack: true });
        else if (refKey(page) !== refKey(but)) flyToPlace(page);
      },
      closePage: (stays = false) => {
        go(close(), false);
        // It sets off once the panel is gone, so it covers nothing by then.
        if (!stays) fly({ comesBack: true });
      },
      cameraReady: () => {
        const ref = pending.current;
        pending.current = null;
        if (ref !== null && !flyToPlace(ref)) fly({ clear: null });
      },
      hover: (ref) => setHighlighted((was) => nextHighlight(was, { type: "hover", ref })),
      unhover: (ref) => setHighlighted((was) => nextHighlight(was, { type: "unhover", ref })),
    };
  }, [whereIs, years, yearStates]);

  return { ...shown, flight, map };
}
