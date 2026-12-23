/** Where the tour of a world's stories is, and what the map is doing for it. */
export interface TourState {
  /** The story shown, counted from 0, or null while the tour is closed. */
  stop: number | null;
  /** The map flies to the story's place, then plays its years, then rests. */
  phase: "flying" | "playing" | "resting";
  /** Goes up each time the map is to go to a stop, the same one again included. */
  visit: number;
}

export type TourEvent =
  | { type: "open"; stop: number }
  | { type: "next" | "back" | "again" | "skip" }
  /** The map is there; the years are played; the reader did something with the map. */
  | { type: "landed" | "played" | "interrupted" };

export const NO_TOUR: TourState = { stop: null, phase: "resting", visit: 0 };

/** The tour of `stops` stories after `event`; the same object when nothing changes. */
export function nextTour(was: TourState, event: TourEvent, stops: number): TourState {
  const over: TourState = { ...NO_TOUR, visit: was.visit };
  // Past the last stop the tour is over, and a world with nothing to tell has none.
  const goTo = (stop: number): TourState =>
    stop < stops ? { stop, phase: "flying", visit: was.visit + 1 } : over;
  if (event.type === "open") return goTo(event.stop);
  if (was.stop === null) return was;
  switch (event.type) {
    case "next":
      return goTo(was.stop + 1);
    case "back":
      return was.stop > 0 ? goTo(was.stop - 1) : was;
    case "again":
      return goTo(was.stop);
    case "skip":
      return over;
    case "landed":
      return was.phase === "flying" ? { ...was, phase: "playing" } : was;
    case "played":
      return was.phase === "playing" ? { ...was, phase: "resting" } : was;
    case "interrupted":
      return was.phase === "resting" ? was : { ...was, phase: "resting" };
  }
}
