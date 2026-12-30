import type { EntityKind } from "@palimpsest/core";
import type { MapViewKind } from "./map/overlay/views.js";
import type { MapStyle } from "./map/style.js";

/**
 * A hook for the tests and the look check, never part of the user's interface: `window.__palimpsest`
 * lets a script move the map to another year, find the drawn settlements and time an overlay tile. It exists only on the
 * development server and in the end-to-end build (`vite build --mode e2e`). `TEST_HOOK` is the
 * constant that says so: everything that builds the hook or counts for it sits behind it, so in
 * the production build the condition is a constant false and the code is dropped (the build is
 * checked for the hook's names).
 */
export interface TestHook {
  /** The present: years run from 0 to this. */
  years: number;
  /** The year the map shows. */
  year(): number;
  /** Shows the map at a year (clamped to 0..years). */
  setYear(year: number): void;
  /** Colours the map by a view ("political", "faith", "peoples", "wealth", "population", "trade"). */
  setView(view: MapViewKind): void;
  /** Draws the map "painted" or "classic". */
  setStyle(style: MapStyle): void;
  /** What a name in text has lit up on the map, or null. */
  highlighted(): { kind: EntityKind; id: number } | null;
  /** The names and the off-screen arrows (CSS px of the map) the last frame drew for it. */
  highlightDrawn(): { names: string[]; arrows: { text: string; x: number; y: number }[] };
  /** The names placed at the current zoom and year: their kind and text. Not all of them are drawn. */
  placedLabels(): { kind: string; text: string }[];
  /**
   * The names actually drawn now, by the same rule the canvas uses (`visibleLabels`): the kind,
   * the full name, the wording drawn (its lines joined by a space), the entity it names and the
   * centre in CSS px from the map's top-left corner, after any slide, and the rectangle it
   * covers (`box`, the same px).
   */
  drawnLabels(): {
    kind: string;
    text: string;
    shown: string;
    ref: { kind: EntityKind; id: number };
    x: number;
    y: number;
    box: { left: number; top: number; right: number; bottom: number };
  }[];
  /**
   * Every living realm's share (0..1) of the world's land cells in the year shown, biggest first,
   * and the share of its land cells the label exclusions cover in the current view (`covered`).
   */
  realmShares(): { id: number; name: string; share: number; covered: number }[];
  /** The landmass holding the most land cells. */
  largestLandmass(): number;
  /** The rectangles no name is drawn on (the controls and the reserved hover corner), CSS px from the map's top-left corner. */
  labelExclusions(): { left: number; top: number; right: number; bottom: number }[];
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
   * The same for a tile of the base map (land, water, rivers and terrain glyphs), drawn on the
   * main thread: NaN when the tile worker holds the scene (open the app with `?tiles=main`).
   */
  timeAtlasTile(z: number, tx: number, ty: number): number;
  /** Where base tiles are drawn: in the tile worker, or on the main thread. */
  tileMode(): "worker" | "main";
  /** One base tile's RGBA bytes in base64, in the map's style, drawn where base tiles are drawn. */
  atlasTilePixels(z: number, tx: number, ty: number): Promise<string>;
  /**
   * How many pixels of the overlay's tiles at the fit level are a realm's tint (soft ink edges and
   * the paper of a town's ring are not), for the year shown: 0 when no realm is alive.
   */
  tintPixels(): number;
  /**
   * How many pixels of the overlay's tiles at the first level that draws trade routes change
   * when the routes open in the year shown are closed: 0 when none is open.
   */
  routePixels(): number;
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
  /**
   * Where the place of an entity (the one a link pans to: a realm's capital, a settlement, the
   * middle of a feature) is on the map in the year shown, CSS px from its top-left corner, or null
   * when it has none.
   */
  placeOnScreen(ref: { kind: EntityKind; id: number }): { x: number; y: number } | null;
  /**
   * The plan on the screen, or null: its camera (metres, and CSS px per metre) and its year,
   * whether it is open (not on its way), and whether its picture is that of the camera and the year.
   */
  plan(): {
    camera: { centerX: number; centerY: number; scale: number };
    year: number;
    isOpen: boolean;
    isSharp: boolean;
  } | null;
  /**
   * On a planet the place in the middle, degrees, how many km make a CSS px there, and the number
   * of the open sheet or null. Null on a flat map. A planet has none of the methods that read or
   * time the tiles, signs and names of a flat map.
   */
  planet(): { north: number; east: number; kmPerPx: number; sheet: number | null } | null;
  /** How many times the timeline has handed a year to the map since the last reset. */
  yearApplications(): number;
  /** Sets that count to 0. */
  resetYearApplications(): void;
  /** How the year-state memo has done so far: lookups it answered, years it built and years held. */
  yearStateStats(): { hits: number; misses: number; size: number };
  /** Times a draw of every overlay tile of the level the whole map fits at in this window, ms each. */
  timeFitOverlayTiles(): number[];
  /** ms to build (uncached) and draw at fit the highlight of `ref` in the year shown. */
  timeHighlight(ref: { kind: EntityKind; id: number }): { geometry: number; draw: number };
  /**
   * The first battle whose one cause is an earlier event, with that cause, or null: so a test
   * of cause links does not pin event ids, which move whenever the world does.
   */
  battleWithOneCause(): { id: number; year: number; cause: number } | null;
}

declare global {
  interface Window {
    __palimpsest?: TestHook;
  }
}

/** True on the development server and in the end-to-end build, false (a constant) in production. */
export const TEST_HOOK: boolean = import.meta.env.DEV || import.meta.env.MODE === "e2e";

/** Registers the hook and returns the function that removes it; does nothing in a production build. */
export function installTestHook(hook: TestHook): () => void {
  if (!TEST_HOOK) return () => {};
  window.__palimpsest = hook;
  return () => {
    if (window.__palimpsest === hook) delete window.__palimpsest;
  };
}
