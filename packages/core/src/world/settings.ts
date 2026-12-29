import { EARTH_RADIUS_KM } from "../geometry/round-mesh";
import { createStreams } from "../rng/streams";
import { GENERATOR_VERSION } from "../version";

/** A piece of the world on a flat map. */
export type FlatSize = "tiny" | "standard" | "deep";
/** A whole planet: one as large as the Earth, and one a tenth as wide for tests. */
export type RoundSize = "planet" | "tiny-planet";
export type WorldSize = FlatSize | RoundSize;

export function isRound(size: WorldSize): size is RoundSize {
  return size === "planet" || size === "tiny-planet";
}

export interface WorldSettingsInput {
  seed: string;
  size?: WorldSize;
  /**
   * Share of the known world (the map inside its open-ocean frame, terrain/known-world.ts) above sea
   * level, in [0.1, 0.7]. On a planet: share of all of it.
   */
  landFraction?: number;
  /** Latitude at the middle of the map, degrees, in [-75, 75]. Not for a planet, which has all. */
  latitudeCenter?: number;
  /** Latitude range covered from north to south, degrees, in [5, 60]. Not for a planet. */
  latitudeSpan?: number;
  /**
   * How much of the rain that the winds could bring falls, in [0.2, 1.2]: at 0.4 the land gets as
   * much as Earth's does.
   */
  rain?: number;
  /** Years of history, an integer in [100, 3000]. Default 400 for the tiny sizes, 1500 for the others. */
  historyYears?: number;
  /** How many peoples begin the history, an integer in [1, 16]; up to 100 on a planet. */
  foundingPeoples?: number;
  /** How restless the world is, in [0, 1]: it scales how often wars, revolts and migrations start. */
  turbulence?: number;
}

export interface ResolvedSettings {
  seed: string;
  size: WorldSize;
  /** Of a flat map, km; 0 on a planet. */
  width: number;
  height: number;
  /** Only on a planet, km. */
  radius?: number;
  /** Width of a cell, km; on a planet that of a cell on land. */
  spacing: number;
  landFraction: number;
  latitudeCenter: number;
  latitudeSpan: number;
  /** How much of the rain that the winds could bring falls. */
  rain: number;
  plateCount: number;
  /**
   * No longer used: continental plates are chosen to hold the crust the land needs. Still drawn,
   * so every later value keeps its draw.
   */
  continentalShare: number;
  /** Highest possible elevation, m. */
  maxPeak: number;
  /** Deepest possible sea floor, m. */
  maxDepth: number;
  /** Years of history: years run from 0 (the dawn) to this (the present). */
  historyYears: number;
  /** Peoples at the dawn of history. */
  foundingPeoples: number;
  /** 0 (calm) to 1 (restless). */
  turbulence: number;
}

/** The settings a seed draws, unless they are chosen. */
const DRAWN = [
  "landFraction",
  "latitudeCenter",
  "latitudeSpan",
  "rain",
  "foundingPeoples",
  "turbulence",
] as const;

/**
 * What a seed can draw for its world: how much land it has, the latitudes it covers, its highest
 * peak (m), its rain and how restless it is. Until 0.5.0 every world lay in the same mild and wet
 * belt, so that all their peoples farmed, and none was calm.
 */
const PLACES = {
  mild: {
    landFraction: [0.28, 0.45],
    latitudeCenter: [35, 55],
    latitudeSpan: [22, 34],
    maxPeak: [3500, 6000],
    rain: [1, 1],
    turbulence: [0.2, 0.8],
  },
  any: {
    landFraction: [0.16, 0.48],
    latitudeCenter: [10, 60],
    latitudeSpan: [22, 34],
    maxPeak: [3500, 6000],
    rain: [0.4, 1],
    turbulence: [0.05, 0.95],
  },
  planet: {
    landFraction: [0.25, 0.35],
    latitudeCenter: [0, 0],
    latitudeSpan: [0, 0],
    maxPeak: [6000, 8500],
    rain: [0.5, 0.85],
    turbulence: [0.05, 0.95],
  },
} as const;

/** What a seed draws from in a version of the generator (they went from 0.5.0 to 1.1.0). */
function placesOf(size: WorldSize, version: string): (typeof PLACES)[keyof typeof PLACES] {
  if (isRound(size)) return PLACES.planet;
  return version.startsWith("0.") ? PLACES.mild : PLACES.any;
}

/** What a world can be asked for beyond its seed, its size and its years. */
export type ChosenSettings = Pick<WorldSettingsInput, (typeof DRAWN)[number]>;

export class SettingsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SettingsError";
  }
}

/** Map size in km, cell spacing in km and the inclusive range of tectonic plate counts. */
export const SIZE_TABLE: Readonly<
  Record<
    FlatSize,
    Readonly<{ width: number; height: number; spacing: number; plates: readonly [number, number] }>
  >
> = Object.freeze({
  tiny: Object.freeze({
    width: 1600,
    height: 1000,
    spacing: 40,
    plates: Object.freeze([6, 10] as const),
  }),
  standard: Object.freeze({
    width: 5000,
    height: 3200,
    spacing: 15,
    plates: Object.freeze([14, 24] as const),
  }),
  deep: Object.freeze({
    width: 6000,
    height: 3800,
    spacing: 9,
    plates: Object.freeze([16, 28] as const),
  }),
});

/**
 * Radius of a planet in km, the width of its cells (on land, on the sea near it and on the open
 * sea), and the inclusive range of tectonic plate counts.
 */
export const ROUND_TABLE: Readonly<
  Record<
    RoundSize,
    Readonly<{
      radius: number;
      cells: readonly [land: number, coast: number, sea: number];
      plates: readonly [number, number];
    }>
  >
> = Object.freeze({
  planet: Object.freeze({
    radius: EARTH_RADIUS_KM,
    cells: Object.freeze([9, 25, 80] as const),
    plates: Object.freeze([34, 46] as const),
  }),
  "tiny-planet": Object.freeze({
    radius: EARTH_RADIUS_KM / 10,
    cells: Object.freeze([40, 50, 80] as const),
    plates: Object.freeze([8, 12] as const),
  }),
});

/** Default years of history per size, and the inclusive range of the drawn founding peoples. */
const HISTORY_TABLE: Readonly<
  Record<WorldSize, Readonly<{ years: number; peoples: readonly [number, number] }>>
> = Object.freeze({
  tiny: Object.freeze({ years: 400, peoples: Object.freeze([2, 3] as const) }),
  standard: Object.freeze({ years: 1500, peoples: Object.freeze([3, 8] as const) }),
  deep: Object.freeze({ years: 1500, peoples: Object.freeze([4, 10] as const) }),
  planet: Object.freeze({ years: 1500, peoples: Object.freeze([40, 75] as const) }),
  "tiny-planet": Object.freeze({ years: 400, peoples: Object.freeze([5, 8] as const) }),
});
/** The most peoples that can be asked for, on a map and on a planet. */
const MOST_PEOPLES = { flat: 16, round: 100 };

const MAX_SEED_LENGTH = 256;

function checkInteger(name: string, value: number, lo: number, hi: number): void {
  checkRange(name, value, lo, hi);
  if (!Number.isInteger(value)) {
    throw new SettingsError(`${name} must be a whole number in [${lo}, ${hi}], got ${value}`);
  }
}

function checkRange(name: string, value: number, lo: number, hi: number): void {
  if (!Number.isFinite(value) || value < lo || value > hi) {
    throw new SettingsError(`${name} must be a number in [${lo}, ${hi}], got ${value}`);
  }
}

/**
 * Validates `input` and fills every missing value from the "settings" stream.
 * All values are always drawn in a fixed order, so overriding one never changes
 * the others. The seed is used verbatim. `version` is the generator that draws: an older one
 * tells what its worlds had from their seed, not how to make them.
 */
export function resolveSettings(
  input: WorldSettingsInput,
  version = GENERATOR_VERSION,
): ResolvedSettings {
  const { seed } = input;
  if (typeof seed !== "string" || seed.trim() === "") {
    throw new SettingsError("seed must not be empty");
  }
  if (seed.length > MAX_SEED_LENGTH) {
    throw new SettingsError(`seed must be at most ${MAX_SEED_LENGTH} characters`);
  }
  const size = input.size ?? "standard";
  if (!Object.prototype.hasOwnProperty.call(HISTORY_TABLE, size)) {
    const sizes = Object.keys(HISTORY_TABLE).join(", ");
    throw new SettingsError(`size must be one of ${sizes}, got ${String(size)}`);
  }
  const round = isRound(size) ? ROUND_TABLE[size] : undefined;
  if (input.landFraction !== undefined) checkRange("landFraction", input.landFraction, 0.1, 0.7);
  if (round !== undefined && (input.latitudeCenter ?? input.latitudeSpan) !== undefined) {
    throw new SettingsError("a planet has every latitude: none can be chosen");
  }
  if (input.latitudeCenter !== undefined) {
    checkRange("latitudeCenter", input.latitudeCenter, -75, 75);
  }
  if (input.latitudeSpan !== undefined) checkRange("latitudeSpan", input.latitudeSpan, 5, 60);
  if (input.rain !== undefined) checkRange("rain", input.rain, 0.2, 1.2);
  if (input.historyYears !== undefined) checkInteger("historyYears", input.historyYears, 100, 3000);
  if (input.foundingPeoples !== undefined) {
    checkInteger(
      "foundingPeoples",
      input.foundingPeoples,
      1,
      MOST_PEOPLES[round ? "round" : "flat"],
    );
  }
  if (input.turbulence !== undefined) checkRange("turbulence", input.turbulence, 0, 1);

  const dims = isRound(size) ? undefined : SIZE_TABLE[size];
  const plates = (round ?? dims)!.plates;
  const rng = createStreams(seed)("settings");
  const places = placesOf(size, version);
  const drawnLand = rng.range(places.landFraction[0], places.landFraction[1]);
  const drawnCenter = rng.range(places.latitudeCenter[0], places.latitudeCenter[1]);
  const drawnSpan = rng.range(places.latitudeSpan[0], places.latitudeSpan[1]);
  const continentalShare = rng.range(0.3, 0.5);
  const maxPeak = rng.range(places.maxPeak[0], places.maxPeak[1]);
  const maxDepth = rng.range(4000, 6000);
  const plateCount = rng.int(plates[0], plates[1]);
  // Drawn after the milestone 1 values, in this order, so those keep their draws.
  const drawnPeoples = rng.int(HISTORY_TABLE[size].peoples[0], HISTORY_TABLE[size].peoples[1]);
  const drawnTurbulence = rng.range(places.turbulence[0], places.turbulence[1]);
  const drawnRain = rng.range(places.rain[0], places.rain[1]);

  const landFraction = input.landFraction ?? drawnLand;
  const latitudeCenter = input.latitudeCenter ?? drawnCenter;
  const latitudeSpan = input.latitudeSpan ?? drawnSpan;
  if (Math.abs(latitudeCenter) + latitudeSpan / 2 > 90) {
    throw new SettingsError(
      `latitudeCenter ${latitudeCenter} and latitudeSpan ${latitudeSpan} put the map beyond a pole`,
    );
  }

  return {
    seed,
    size,
    width: dims?.width ?? 0,
    height: dims?.height ?? 0,
    ...(round && { radius: round.radius }),
    spacing: round?.cells[0] ?? dims!.spacing,
    landFraction,
    latitudeCenter,
    latitudeSpan,
    rain: input.rain ?? drawnRain,
    plateCount,
    continentalShare,
    maxPeak,
    maxDepth,
    historyYears: input.historyYears ?? HISTORY_TABLE[size].years,
    foundingPeoples: input.foundingPeoples ?? drawnPeoples,
    turbulence: input.turbulence ?? drawnTurbulence,
  };
}

/**
 * The settings a world does not have from its seed: without them the seed makes another world.
 * They are told by drawing again as the version that made the world drew, since links and the ids
 * of kept worlds say only what was chosen.
 */
export function chosenSettings(settings: ResolvedSettings, version: string): ChosenSettings {
  const { seed, size } = settings;
  const drawn = resolveSettings({ seed, size }, version);
  const chosen: ChosenSettings = {};
  for (const name of DRAWN) if (settings[name] !== drawn[name]) chosen[name] = settings[name];
  return chosen;
}
