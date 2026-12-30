import type { EntityRef, FlatWorld } from "@palimpsest/core";
import type { TileScene } from "../map/atlas/scene.js";
import type { Camera, Inset } from "../map/camera.js";
import type { MapKeys } from "../map/map-keys.js";
import type { OverlayScene } from "../map/overlay/overlay-scene.js";
import type { Sign } from "../map/overlay/signs.js";
import type { ViewColouring } from "../map/overlay/views.js";
import type { WorkerTiles } from "../map/tile-client.js";
import type { MadeFlat, MadePlanet } from "../worker/protocol.js";
import type { Pointed } from "./Legend.js";
import type { Hover } from "./map-info.js";
import type { PlanControls } from "./plan/use-plan.js";
import type { Flight, MapControls, MapShown } from "./use-map-state.js";

/** A flat world, or a sheet of a planet, with all that its map is drawn from. */
export interface Ground {
  world: FlatWorld;
  overlay: OverlayScene;
  /** What draws the tiles; null when the page does. */
  tiles: WorkerTiles | null;
  /** What the page draws them from. With a worker its buffers are the worker's, or it is null. */
  scene: TileScene | null;
}

/** A finished world as the screen has it: a flat one with who draws its tiles, or a planet. */
export type Ready = (MadeFlat & { tiles: WorkerTiles | null }) | MadePlanet;

/** A flat map in view, and how it is seen. */
export interface FlatView {
  ground: Ground;
  camera: Camera;
  /**
   * Whether the plan of a settlement lies on this map. That of a town of a planet lies on the sheet
   * of its own land, though others may show the town at their rim.
   */
  hasPlanOf: (settlement: number) => boolean;
}

/** What stands out on the map. */
export interface Lit {
  /** What the open page is about, which is followed through the years, or the tour's story. */
  subject: EntityRef | null;
  isStory: boolean;
  /** What a name in text points at. */
  named: EntityRef | null;
  /** What the reader points at in the legend. */
  entry: Pointed | null;
  /** The sign of the key whose places are shown. */
  sign: Sign | null;
}

/**
 * What the screen (its pages, its timeline and its legend) asks of whatever shows the world, and
 * what it hears from it.
 */
export interface StageProps {
  shown: MapShown;
  map: MapControls;
  /** Where to go. `inset` tells, when it sets off, how much of the map the panels cover, CSS px. */
  flight: (Flight & { inset: () => Inset }) | null;
  /** The colours of the view, and those of what the reader left in colour of it. */
  colouring: ViewColouring;
  coloured: ViewColouring;
  /** Another one when something else is lit. */
  lit: Lit;
  isPlaying: boolean;
  /** The box that holds the map and the controls over it. */
  screen: { readonly current: HTMLElement | null };
  inset: () => Inset;
  /** The controls, CSS px of the map: no name is drawn on them. */
  labelExclusions: () => readonly DOMRectReadOnly[];
  /** Another one when a control comes or goes. */
  controlsKey: string;
  /** Something lies over the whole map: it draws nothing. */
  isCovered: boolean;
  /** Whether a click opens the page of what it is on. */
  opensPages: boolean;
  /** What the keys do besides moving the map. */
  keys: MapKeys;
  plan: PlanControls;
  /** The stage keeps here the flat map in view, null while there is none. */
  flat: { current: FlatView | null };
  /** The last picture of the world in the making, which the map takes the place of. */
  cover: HTMLCanvasElement | null;
  /** How many years the timeline has handed over, for the test hook. */
  applications: { current: number };
  /** The map is so close, CSS px per km. */
  onScale: (scale: number) => void;
  onHover: (hover: Hover) => void;
  /** The map has arrived where `flight` asked. */
  onLanded: () => void;
  /** The reader moves the map, which ends a flight if there was one. */
  onTakenOver: (wasFlying: boolean) => void;
  /** All that is in view shows the year. */
  onDrawn: (year: number) => void;
}
