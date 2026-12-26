import type { EntityRef } from "@palimpsest/core";
import { createContext, useContext } from "react";
import { sameRef } from "./refs.js";

/**
 * What a link in text can do, given to every link by one context: open the page it names, light
 * it up on the map while the pointer or the keyboard focus is on it, move the timeline to a year,
 * and say what colour the thing it names has on the map.
 */
export interface Reader {
  open(ref: EntityRef): void;
  /** The pointer entered the link, or it took the focus; `anchor` is the link, for the card. */
  hover(ref: EntityRef, anchor?: Element): void;
  /** The pointer left the link, or it lost the focus: clears the highlight only if `ref` is lit. */
  unhover(ref: EntityRef): void;
  goToYear(year: number): void;
  /** Moves the map so that all that lights up for `ref` is in sight. */
  show(ref: EntityRef): void;
  /** The colour `ref` has on the map now, for the chip before its name, or null for no chip. */
  chip(ref: EntityRef): string | null;
}

const NOTHING: Reader = {
  open: () => {},
  hover: () => {},
  unhover: () => {},
  goToYear: () => {},
  show: () => {},
  chip: () => null,
};

/** Outside a provider (a page rendered on its own, in a test) links do nothing more than show. */
export const ReaderContext = createContext<Reader>(NOTHING);

export function useReader(): Reader {
  return useContext(ReaderContext);
}

/**
 * The thing lit up after a hover or an unhover. The last hover wins, and an unhover clears only its
 * own highlight: a pointer that leaves one name after it entered the next keeps the next lit.
 */
export function nextHighlight(
  current: EntityRef | null,
  event: { type: "hover" | "unhover"; ref: EntityRef },
): EntityRef | null {
  if (event.type === "hover") {
    return current !== null && sameRef(current, event.ref) ? current : event.ref;
  }
  return current !== null && sameRef(current, event.ref) ? null : current;
}
