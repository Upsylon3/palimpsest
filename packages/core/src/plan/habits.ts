import { Biome } from "../biomes/biomes";
import { createStreams } from "../rng/streams";
import type { Way } from "../peoples/ways";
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
  /** What it lives by, which tells what a home in its villages is. */
  way: Way;
  /** The land it works for each of its people, against what farmers need. */
  acre: number;
}

const ACRE: Readonly<Record<Way, number>> = {
  farming: 1,
  herding: 0.1,
  fishing: 0.5,
  hills: 0.7,
  forest: 0.35,
};

/** What a way of life makes of the habits that chance and the land gave a people. */
const BENT: Readonly<Record<Way, (h: Habits, raw: Raw) => Partial<Habits>>> = {
  farming: () => ({}),
  // Rings of tents about a wide green, where the herds stand at night.
  herding: (h, raw) => ({
    regular: h.regular * 0.35,
    ring: mix(0.7, 1, raw.ring),
    axis: h.axis * 0.4,
    depth: h.depth * 1.2,
    front: h.front * 1.45,
    court: 0,
    round: 0,
    scatter: clamp(h.scatter + 0.25, 0, 1),
    open: mix(44, 84, raw.open),
    openLong: mix(1, 1.5, raw.openLong),
    openRound: 1,
    facing: -1,
  }),
  // Strung along the shore, narrow, with the gable to the water.
  fishing: (h) => ({
    axis: clamp(h.axis + 0.3, 0, 1),
    front: h.front * 0.85,
    gable: true,
    scatter: h.scatter * 0.6,
  }),
  // Close together on a height, over small walled fields.
  hills: (h, raw) => ({
    regular: h.regular * 0.4,
    axis: h.axis * 0.5,
    block: h.block * 0.75,
    depth: h.depth * 0.8,
    front: h.front * 0.85,
    gap: h.gap * 0.5,
    aspect: mix(0.9, 1.4, raw.aspect),
    round: 0,
    scatter: 0,
    alley: clamp(h.alley + 0.3, 0, 1),
    open: h.open * 0.7,
    parcel: h.parcel * 0.6,
    hedge: mix(0.55, 1, raw.hedge),
    strip: h.strip * 0.5,
    radial: false,
    roof: h.roof === "mud" ? "mud" : "slate",
  }),
  // Long houses of logs, far apart, with little cleared between them.
  forest: (h, raw) => ({
    depth: h.depth * 1.15,
    front: h.front * 1.3,
    gap: clamp(h.gap + 0.15, 0, 0.75),
    aspect: mix(2.2, 3.4, raw.aspect),
    court: 0,
    round: 0,
    scatter: clamp(h.scatter + 0.5, 0, 1),
    open: h.open * 0.8,
    radial: false,
    roof: raw.roof > 0.3 ? "shingle" : "thatch",
  }),
};

/** What grows where each people comes from. */
export const homeBiomes = ({ society, provinces, geography }: World): Uint8Array =>
  Uint8Array.from(
    society.peoples,
    ({ originProvince }) => geography.biome[provinces.provinces[originProvince]!.seat]!,
  );

/**
 * How a people builds. The first peoples draw their habits by chance; a daughter people has its
 * parent's, each a little changed, so that a region looks related. The land they come from bends
 * them (no gaps in dry heat, wood where forests grow), and so does what they live by (`BENT`).
 */
export function habitsOf(world: World, people: number, homes: Uint8Array): Habits {
  const { peoples } = world.society;
  const line: number[] = [];
  for (let p = people; p >= 0; p = peoples[p]!.parent) line.unshift(p);
  const raw = Object.fromEntries(KEYS.map((k) => [k, 0.5])) as Raw;
  line.forEach((p, i) => {
    const rng = createStreams(`${world.settings.seed}/habits/${p}`)("habits");
    for (const k of KEYS)
      raw[k] = i === 0 ? rng.next() : clamp(raw[k] + rng.range(-0.3, 0.3), 0, 1);
  });
  const { culture } = peoples[people]!;
  const biome = homes[people]!;
  const dry = biome === Biome.Desert || biome === Biome.Savanna || biome === Biome.Shrubland;
  const wood =
    biome === Biome.Taiga || biome === Biome.TemperateForest || biome === Biome.TropicalForest;
  const way = culture.subsistence;
  const trade = culture.mercantile;
  const habits: Habits = {
    regular: clamp(raw.regular * 1.1 - 0.15 + 0.2 * culture.martial, 0, 1),
    ring: raw.ring,
    axis: raw.axis,
    block: mix(45, 130, raw.block),
    side: mix(80, 360, raw.side),
    depth: mix(20, 52, raw.depth) * (1 - 0.2 * trade),
    front: mix(8, 18, raw.front) * (1 - 0.2 * trade),
    gap: clamp(raw.gap * 0.75 + (wood ? 0.15 : 0) - (dry ? 0.3 : 0), 0, 0.7),
    setback: raw.setback < 0.5 ? 0 : (raw.setback - 0.5) * 14,
    aspect: mix(0.9, 2.6, raw.aspect),
    gable: raw.gable > 0.5,
    court: clamp(raw.court * 1.1 - 0.55 + (dry ? 0.45 : 0), 0, 0.9),
    round: raw.round > 0.93 ? 0.6 : 0,
    scatter: clamp(raw.scatter * 1.5 - 0.55, 0, 1),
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
    way,
    acre: ACRE[way],
  };
  return { ...habits, ...BENT[way](habits, raw) };
}
