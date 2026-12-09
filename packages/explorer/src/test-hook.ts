import type { EntityKind } from "@palimpsest/core";

/**
 * A hook for the tests and the look check, never part of the user's interface: `window.__palimpsest`
 * lets a script move the map to another year, find the drawn settlements and time an overlay tile. It exists only on the
 * development server and in the end-to-end build (`vite build --mode e2e`); in the production
 * build the condition is a constant false and the code is dropped.
 */
export interface TestHook {
  /** The present: years run from 0 to this. */
  years: number;
  /** The year the map shows. */
  year(): number;
  /** Shows the map at a year (clamped to 0..years). */
  setYear(year: number): void;
  /** The names placed at the current zoom and year: their kind and text. */
  placedLabels(): { kind: string; text: string }[];
  /** The display names of the realms alive in the year shown, as `displayName` gives them. */
  realmNames(): string[];
  /**
   * Places the names for the current year at the current zoom from scratch (a fresh `YearState`,
   * candidates and placement, no cache) and returns how long it took, ms, and how many it placed.
   * With `warm` false the text widths are measured afresh, as the first placement of a session.
   */
  timeLabelPlacement(warm: boolean): { ms: number; placed: number };
  /** Draws one overlay tile into a scratch canvas, to the last pixel, and returns how long it took, ms. */
  timeOverlayTile(z: number, tx: number, ty: number): number;
  /**
   * How many pixels of the overlay's tiles at the fit level are a realm's tint (soft ink edges and
   * the paper of a town's ring are not), for the year shown: 0 when no realm is alive.
   */
  tintPixels(): number;
  /**
   * The symbols drawn at the current zoom and year that lie in the window: the name the hover
   * panel gives ("Ruins of X" for a ruin), the role ("Village", "Town", "City" or "Ruins") and the
   * place in CSS px from the map's top-left corner.
   */
  drawnSettlements(): { name: string; role: string; x: number; y: number }[];
  /**
   * How many pixels within 6 CSS px of a point of the map (CSS px from its top-left corner) are ink
   * in the overlay's tile drawn with the settlement symbols and not in the same tile drawn without
   * them: a symbol there leaves some, open ground (and any border, coast or river) none.
   */
  symbolInkAt(x: number, y: number): number;
  /** Opens the page of an entity in the page panel, as a click on it would. */
  openPage(ref: { kind: EntityKind; id: number }): void;
  /** The entity whose page is open, or null. */
  openedPage(): { kind: EntityKind; id: number } | null;
  /** How many times the timeline has handed a year to the map since the last reset. */
  yearApplications(): number;
  /** Sets that count to 0. */
  resetYearApplications(): void;
  /** How the year-state memo has done so far: lookups it answered, years it built and years held. */
  yearStateStats(): { hits: number; misses: number; size: number };
  /** Times a draw of every overlay tile of the level the whole map fits at in this window, ms each. */
  timeFitOverlayTiles(): number[];
}

declare global {
  interface Window {
    __palimpsest?: TestHook;
  }
}

const enabled = import.meta.env.DEV || import.meta.env.MODE === "e2e";

/** Registers the hook and returns the function that removes it; does nothing in a production build. */
export function installTestHook(hook: TestHook): () => void {
  if (!enabled) return () => {};
  window.__palimpsest = hook;
  return () => {
    if (window.__palimpsest === hook) delete window.__palimpsest;
  };
}
