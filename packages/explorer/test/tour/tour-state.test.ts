import { describe, expect, it } from "vitest";
import { NO_TOUR, nextTour, type TourEvent, type TourState } from "../../src/ui/tour/tour-state.js";

const after = (stops: number, ...events: TourEvent[]): TourState =>
  events.reduce((state, event) => nextTour(state, event, stops), NO_TOUR);

describe("nextTour", () => {
  it("lets the reader come first: an interruption stops the playing and keeps the card", () => {
    const open: TourEvent = { type: "open", stop: 0 };
    const playing = after(3, open, { type: "landed" });
    expect(playing).toMatchObject({ stop: 0, phase: "playing" });

    const stopped = nextTour(playing, { type: "interrupted" }, 3);
    expect(stopped).toMatchObject({ stop: 0, phase: "resting" });
    // A flight that ends after all, or a last year, does not start it again.
    expect(nextTour(stopped, { type: "landed" }, 3)).toBe(stopped);

    // Next carries on, and after the last stop the tour is over.
    const second = nextTour(stopped, { type: "next" }, 3);
    expect(second).toMatchObject({ stop: 1, phase: "flying" });
    expect(after(3, { type: "open", stop: 2 }, { type: "next" }).stop).toBeNull();
    // A world with nothing to tell has no tour.
    expect(after(0, open).stop).toBeNull();
  });
});
