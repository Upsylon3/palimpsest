import { Biome } from "../biomes/biomes";
import { createStreams } from "../rng/streams";
import type { World } from "../world/types";
import { clamp, mix } from "./geometry";

/** What roofs are made of, which tells most of a town's colour. */
export const ROOFS = ["thatch", "tile", "slate", "mud", "shingle"] as const;
export type Roof = (typeof ROOFS)[number];

/** The habits with a number of their own, 0 to 1, that a daughter people changes a little. */
const KEYS = [
  "regular",
  "ring",
  "axis",
  "block",
  "depth",
  "front",
  "gap",
  "setback",
  "aspect",
  "gable",
  "court",
  "round",
  "scatter",
  "alley",
  "open",
  "openLong",
  "openRound",
  "temple",
  "facing",
  "turn",
  "strip",
  "lot",
  "wind",
  "parcel",
  "jitter",
  "hedge",
  "radial",
  "orchard",
  "roof",
  "side",
] as const;
type Raw = Record<(typeof KEYS)[number], number>;

/** How a people builds and farms. There are no types to choose from: every habit is a number of its own. */
export interface Habits {
  /** 0: streets run as they come. 1: straight and square. */
  regular: number;
  /** How much streets circle the middle rather than cross it. */
  ring: number;
  /** 0: a compact place. 1: one strung along its roads. */
  axis: number;
  /** Metres between side streets, and how long a lane runs on. */
  block: number;
  side: number;
  /** A town plot, in metres. */
  depth: number;
  front: number;
  /** The share of a front left open, and the metres to the street. */
  gap: number;
  setback: number;
  /** A house's length over its width, and whether its gable faces the street. */
  aspect: number;
  gable: boolean;
  /** The share of houses round a court, and of round ones. */
  court: number;
  round: number;
  /** How far apart farms stand in a village, and how many lanes end blindly. */
  scatter: number;
  alley: number;
  /** The open place in the middle: its size in metres (0 for a mere crossing), length over width, round or square. */
  open: number;
  openLong: number;
  openRound: number;
  /** Where the temple stands: under 1/3 on the open place, under 2/3 at its side, else on the highest ground. */
  temple: number;
  /** The way every house faces whatever its street, as a part of a full turn; -1 when houses follow the street. */
  facing: number;
  /** Fields: ploughed strips, length over width, winding, size in metres, unevenness, hedges, set round the place. */
  strip: number;
  lot: number;
  wind: number;
  parcel: number;
  jitter: number;
  hedge: number;
  radial: boolean;
  orchard: number;
  roof: Roof;
  /** Whether it lives by its herds, or by fishing. */
  herds: boolean;
  fishes: boolean;
}

/**
 * How a people builds. The first peoples draw their habits by chance; a daughter people has its
 * parent's, each a little changed, so that a region looks related. The land and the way of life
 * they come from bend them: no gaps in dry heat, wide plots for herds, wood where forests grow.
 */
export function habitsOf(world: World, people: number): Habits {
  const { peoples } = world.society;
  const line: number[] = [];
  for (let p = people; p >= 0; p = peoples[p]!.parent) line.unshift(p);
  const raw = Object.fromEntries(KEYS.map((k) => [k, 0.5])) as Raw;
  line.forEach((p, i) => {
    const rng = createStreams(`${world.settings.seed}/habits/${p}`)("habits");
    for (const k of KEYS)
      raw[k] = i === 0 ? rng.next() : clamp(raw[k] + rng.range(-0.3, 0.3), 0, 1);
  });
  const { culture, originProvince } = peoples[people]!;
  const biome = world.geography.biome[world.provinces.provinces[originProvince]!.seat]!;
  const dry = biome === Biome.Desert || biome === Biome.Savanna || biome === Biome.Shrubland;
  const wood =
    biome === Biome.Taiga || biome === Biome.TemperateForest || biome === Biome.TropicalForest;
  const herds = culture.subsistence === "herding";
  const fishes = culture.subsistence === "fishing";
  const trade = culture.mercantile;
  return {
    regular: clamp(raw.regular * 1.1 - 0.15 + 0.2 * culture.martial, 0, 1),
    ring: raw.ring,
    axis: clamp(raw.axis + (fishes ? 0.3 : 0), 0, 1),
    block: mix(45, 130, raw.block),
    side: mix(80, 360, raw.side),
    depth: mix(20, 52, raw.depth) * (1 - 0.2 * trade + (herds ? 0.2 : 0)),
    front: mix(8, 18, raw.front) * (1 - 0.2 * trade + (herds ? 0.3 : 0)),
    gap: clamp(raw.gap * 0.75 + (wood ? 0.15 : 0) - (dry ? 0.3 : 0), 0, 0.7),
    setback: raw.setback < 0.5 ? 0 : (raw.setback - 0.5) * 14,
    aspect: mix(0.9, 2.6, raw.aspect),
    gable: raw.gable > 0.5,
    court: clamp(raw.court * 1.1 - 0.55 + (dry ? 0.45 : 0), 0, 0.9),
    round: herds && raw.round > 0.45 ? 0.85 : raw.round > 0.93 ? 0.6 : 0,
    scatter: clamp(raw.scatter * 1.5 - 0.55 + (herds ? 0.15 : 0), 0, 1),
    alley: clamp(raw.alley * 1.2 - 0.4 + (dry ? 0.3 : 0), 0, 1),
    open: raw.open < 0.22 ? 0 : mix(16, 46, raw.open) * (1 + 0.4 * trade),
    openLong: mix(1, 4.4, raw.openLong * raw.openLong),
    openRound: raw.openRound,
    temple: raw.temple,
    facing: raw.facing > 0.78 ? raw.turn : -1,
    strip: raw.strip,
    lot: 1 + 3.4 * raw.lot * raw.lot,
    wind: raw.wind,
    parcel: mix(80, 230, raw.parcel),
    jitter: mix(0.08, 0.95, raw.jitter),
    hedge: raw.hedge,
    radial: raw.radial > 0.72,
    orchard: raw.orchard,
    roof: dry
      ? raw.roof > 0.8
        ? "tile"
        : "mud"
      : wood
        ? raw.roof > 0.6
          ? "shingle"
          : "thatch"
        : raw.roof > 0.66
          ? "slate"
          : raw.roof > 0.4
            ? "tile"
            : "thatch",
    herds,
    fishes,
  };
}
