/**
 * A hook for the tests and the look check, never part of the user's interface: `window.__palimpsest`
 * lets a script move the map to another year and time an overlay tile. It exists only on the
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
