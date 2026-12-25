import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { lessMotion } from "../map/motion.js";
import type { MapControls } from "./use-map-state.js";

/** How many years go by in a second. */
export const YEARS_A_SECOND = 30;
/** The most that one frame counts for, ms: a slow machine takes longer and skips no century. */
const LONGEST_FRAME = 250;

export interface Player {
  isPlaying: boolean;
  /** Plays the years on, or stops them. */
  toggle: () => void;
}

/**
 * Plays the years, from the one shown (or from the first, when that is the last) to the present.
 * They go by the clock, each once the one before is drawn (`isDrawn`), so that a slow machine
 * shows fewer of them. Where less motion is asked for they go in steps, one a second. Any year the
 * player did not set is the reader's doing, and stops it.
 */
export function usePlay(map: MapControls, year: number, isDrawn: () => boolean): Player {
  const [isPlaying, setPlaying] = useState(false);
  const set = useRef(year);
  useLayoutEffect(() => {
    if (year !== set.current) setPlaying(false);
    set.current = year;
  }, [year]);
  const drawn = useRef(isDrawn);
  drawn.current = isDrawn;

  useEffect(() => {
    if (!isPlaying) return;
    const show = (next: number): void => {
      set.current = next;
      map.setYear(next);
    };
    const start = set.current < map.years ? set.current : 0;
    if (start !== set.current) show(start);
    const inSteps = lessMotion();
    let gone = 0;
    let last: number | null = null;
    const step = (t: number): void => {
      frame = requestAnimationFrame(step);
      if (map.now.current.year !== set.current || !drawn.current()) return;
      if (set.current >= map.years) return setPlaying(false);
      gone += Math.min(t - (last ?? t), LONGEST_FRAME) / 1000;
      last = t;
      const passed = YEARS_A_SECOND * (inSteps ? Math.floor(gone) : gone);
      const next = Math.min(map.years, start + Math.floor(passed));
      if (next !== set.current) show(next);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [isPlaying, map]);

  const toggle = useCallback(() => setPlaying((was) => !was), []);
  return { isPlaying, toggle };
}
