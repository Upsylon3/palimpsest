import type { Stories, Story } from "@palimpsest/core";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { OverlayScene } from "../../map/overlay/overlay-scene.js";
import { openPage } from "../pages/page-history.js";
import { refKey } from "../refs.js";
import type { MapControls, MapShown } from "../use-map-state.js";
import { NO_TOUR, nextTour, type TourEvent } from "./tour-state.js";
import { boundsOfStory, viewOfStory, yearAt } from "./tour-view.js";

/** How long the years of a story take to play, ms. */
const PLAY_MS = 3000;
/** How long a new world's whole map is in view before its tour sets off, ms. */
const FIRST_LOOK_MS = 700;

/** What moves the tour on. It stays the same object for one world. */
export interface TourControls {
  open(stop: number): void;
  next(): void;
  back(): void;
  /** The same story once more. */
  again(): void;
  /** Ends the tour, on the whole map in the present. */
  skip(): void;
  /** What the map view reports: it has arrived, it has drawn a year, the reader moves it. */
  landed(): void;
  drawn(year: number): void;
  takenOver(): void;
}

/** The story the tour is at, its place in the tour from 0, and how many there are. */
export interface TourStop {
  story: Story;
  stop: number;
  stops: number;
}

/**
 * The tour of a world's stories: at each stop the map flies to the story's place, in the view that
 * suits it, plays its years and rests. The reader comes first: moving the map, opening a page or
 * changing the year stops the playing and leaves the story where it is. With `opens` the tour sets
 * off by itself once the map is drawn, unless the reader has done something by then.
 */
export function useTour(
  { tour: stories }: Stories,
  overlay: OverlayScene,
  shown: MapShown,
  map: MapControls,
  opens: boolean,
): { at: TourStop | null; tour: TourControls } {
  const [state, setState] = useState(NO_TOUR);
  const now = useRef(state);
  const page = refKey(openPage(shown.pages));
  // The year and the page the tour set last, and the year the map has drawn since.
  const set = useRef({ year: shown.year, page, drawn: -1 });
  const first = useRef({ waits: opens, timer: 0 });

  const { tour, send, setYear } = useMemo(() => {
    const setYear = (year: number): void => {
      set.current = { ...set.current, year, drawn: -1 };
      map.setYear(year);
    };
    const send = (event: TourEvent): void => {
      const was = now.current;
      const is = nextTour(was, event, stories.length);
      if (is === was) return;
      now.current = is;
      setState(is);
      if (is.stop === null) {
        if (was.stop === null) return;
        map.setView("political");
        setYear(map.years);
        map.show(null);
      } else if (is.visit !== was.visit) {
        const story = stories[is.stop]!;
        if (openPage(map.now.current.pages) !== null) map.closePage(null);
        set.current.page = refKey(null);
        map.setView(viewOfStory(story));
        // Where less motion is asked for, the years play only when the reader asks.
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        setYear(still && event.type !== "again" ? story.to : story.from);
        map.show(boundsOfStory(overlay, story));
      }
    };
    const tour: TourControls = {
      open: (stop) => send({ type: "open", stop }),
      next: () => send({ type: "next" }),
      back: () => send({ type: "back" }),
      again: () => send({ type: "again" }),
      skip: () => send({ type: "skip" }),
      landed: () => send({ type: "landed" }),
      drawn: (year) => {
        set.current.drawn = year;
        if (!first.current.waits) return;
        first.current.waits = false;
        first.current.timer = window.setTimeout(() => tour.open(0), FIRST_LOOK_MS);
      },
      takenOver: () => {
        first.current.waits = false;
        window.clearTimeout(first.current.timer);
        send({ type: "interrupted" });
      },
    };
    return { tour, send, setYear };
  }, [stories, overlay, map]);
  useEffect(() => () => window.clearTimeout(first.current.timer), []);

  // A year or a page the tour did not set is the reader's doing.
  useLayoutEffect(() => {
    if (shown.year !== set.current.year || page !== set.current.page) tour.takenOver();
  }, [tour, shown.year, page]);

  // The years play by the clock, each once the one before is drawn: a slow machine shows fewer.
  useEffect(() => {
    if (state.stop === null || state.phase !== "playing") return;
    const from = set.current.year;
    const { to } = stories[state.stop]!;
    let start: number | null = null;
    const step = (t: number): void => {
      const { year, drawn } = set.current;
      if (drawn === year) {
        if (year === to) return send({ type: "played" });
        start ??= t;
        const next = yearAt(from, to, (t - start) / PLAY_MS);
        if (next !== year) setYear(next);
      }
      frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [state, stories, send, setYear]);

  const at = useMemo(
    () =>
      state.stop === null
        ? null
        : { story: stories[state.stop]!, stop: state.stop, stops: stories.length },
    [state.stop, stories],
  );
  return { at, tour };
}
