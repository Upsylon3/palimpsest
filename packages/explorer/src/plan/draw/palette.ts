import { Biome, type CropKind, type Plan } from "@palimpsest/core";
import type { MapStyle } from "../../map/style.js";

// The colours of the plans: those of the painted map, as they look from closer by. All of them are
// here, so that they can be weighed against one another.

/** The land by its climate: the ground near a place, the patches where nobody mows, and the trees. */
export interface Land {
  ground: string;
  wild: string;
  /** Three greens of crowns, from the usual one to the rarest. */
  crowns: readonly [string, string, string];
  /** Pointed trees that keep their needles. */
  conifers: boolean;
}

const TEMPERATE: Land = {
  ground: "#efe8cd",
  wild: "#d3d9a2",
  crowns: ["#a3b172", "#91a263", "#b7bf82"],
  conifers: false,
};
const LANDS: Partial<Record<Biome, Land>> = {
  [Biome.Ice]: {
    ground: "#eff0e9",
    wild: "#dfe7e6",
    crowns: ["#9fae94", "#8fa187", "#aebaa0"],
    conifers: true,
  },
  [Biome.Tundra]: {
    ground: "#ebe8d6",
    wild: "#d2d6b6",
    crowns: ["#a5ad83", "#969f77", "#b6bb94"],
    conifers: true,
  },
  [Biome.Taiga]: {
    ground: "#ebe7cd",
    wild: "#cbd2a5",
    crowns: ["#889c6c", "#788d5f", "#9aab7b"],
    conifers: true,
  },
  [Biome.TemperateForest]: TEMPERATE,
  [Biome.TemperateGrassland]: {
    ground: "#f2ebcd",
    wild: "#dbdca2",
    crowns: ["#abb676", "#9ba969", "#bfc488"],
    conifers: false,
  },
  [Biome.Shrubland]: {
    ground: "#f2e6c4",
    wild: "#ded59c",
    crowns: ["#adb27c", "#9ca26c", "#c0c18e"],
    conifers: false,
  },
  [Biome.Desert]: {
    ground: "#f3e2ba",
    wild: "#ebd19c",
    crowns: ["#afb17f", "#9fa370", "#c0be90"],
    conifers: false,
  },
  [Biome.Savanna]: {
    ground: "#f2e4bd",
    wild: "#e2d295",
    crowns: ["#b0b270", "#a0a463", "#c2c181"],
    conifers: false,
  },
  [Biome.TropicalForest]: {
    ground: "#eae6c3",
    wild: "#c3d090",
    crowns: ["#89a963", "#799a56", "#9db773"],
    conifers: false,
  },
  [Biome.Wetland]: {
    ground: "#e8e5c8",
    wild: "#c6d1a1",
    crowns: ["#98ab74", "#889d67", "#abb985"],
    conifers: false,
  },
  [Biome.Alpine]: {
    ground: "#ebe6d4",
    wild: "#d2d7b9",
    crowns: ["#879a73", "#778b65", "#98a883"],
    conifers: true,
  },
};
export const landOf = ({ ground }: Plan): Land => LANDS[ground.biome as Biome] ?? TEMPERATE;

/** Where light falls on a slope, and where it does not. */
export const LIT = "#fffaea";
export const SHADED = "#7d6a4e";
/** Low ground along a river. */
export const MEADOW = "#c5d295";
export const SAND = "#ecdcae";

/**
 * Water from the shore outwards, and the ink of the lines on it; a river is open water with a deeper
 * middle.
 */
export interface Water {
  shallow: string;
  open: string;
  deep: string;
  ink: string;
}
/** Blue like the sea of the painted map that the reader comes from, or parchment like the classic one's. */
export const WATERS: Readonly<Record<MapStyle, Water>> = {
  painted: { shallow: "#d3dbd0", open: "#c5d0ca", deep: "#b2c2c2", ink: "52, 62, 78" },
  classic: { shallow: "#e6dabb", open: "#ddcfac", deep: "#d0c19a", ink: "66, 54, 38" },
};
export const FOAM = "rgba(252, 250, 238, 0.75)";

/** What grows for the place itself, by the use of a field: each in three shades. */
export const FIELDS: readonly { until: number; shades: readonly [string, string, string] }[] = [
  { until: 0.24, shades: ["#e8d592", "#ecdb9f", "#e2cd86"] },
  { until: 0.42, shades: ["#e6d6ab", "#eaddb8", "#dfcd9d"] },
  { until: 0.62, shades: ["#dad898", "#e0dea6", "#d2d08b"] },
  { until: 0.8, shades: ["#c8d08c", "#d0d79a", "#bfc880"] },
  { until: 0.9, shades: ["#dbc49c", "#e2cea9", "#d2b98e"] },
  { until: 1.01, shades: ["#ced79c", "#d5dda8", "#c5cf90"] },
];
/** Fields that lie fallow or are grazed have no rows. */
export const ROWLESS = 0.8;

/**
 * How a crop that is grown to sell looks: its ground, how far apart its rows are (metres), and
 * whether they are plants in a row, trees or hedges.
 */
export const CROP_LOOKS: Readonly<
  Record<CropKind, { ground: string; gap: number; as: "plants" | "trees" | "hedges"; ink: string }>
> = {
  vines: { ground: "#dcd9a6", gap: 5.5, as: "plants", ink: "rgba(98, 116, 58, 0.8)" },
  olives: { ground: "#e6dcae", gap: 11, as: "trees", ink: "#abb38a" },
  mulberries: { ground: "#dcdea8", gap: 9, as: "trees", ink: "#9db372" },
  tea: { ground: "#cfd89f", gap: 6, as: "hedges", ink: "rgba(112, 140, 78, 0.5)" },
  cane: { ground: "#d3dc9a", gap: 4, as: "hedges", ink: "rgba(138, 160, 80, 0.5)" },
  dyes: { ground: "#dfcbbd", gap: 5, as: "plants", ink: "rgba(150, 82, 90, 0.6)" },
  flax: { ground: "#d8ddc2", gap: 5, as: "plants", ink: "rgba(122, 122, 172, 0.55)" },
};

/** The ground of streets and open places: trodden earth, the paving of a city, and grass. */
export const EARTH = "#f6eccf";
export const PAVED = "#eee6cf";
export const GREEN = "#d0d99b";
/** The edge of a street, and ground worn bare beside it. */
export const VERGE = "rgba(112, 84, 50, 0.55)";
export const WORN = "#efe2bd";
/** The cloths over the stalls of a market. */
export const AWNINGS = ["#c98c68", "#e9ddba", "#97a99c", "#d9b86c", "#b7776a", "#efe6cd"] as const;
/** A plot in a town: its garden, and its yard. */
export const GARDEN = "#cfd69a";
export const YARD = "#e8dab2";
/** What grows in the beds of gardens. */
export const BEDS = ["#b3c07e", "#c4bd86", "#a5b673", "#cdb58a"] as const;
export const HEDGE = "rgba(96, 112, 62, 0.8)";

/** Dressed stone in the light and in the shade; planks; and what is burnt or dark within. */
export const STONE = "#dccfac";
export const STONE_SHADED = "#b7a682";
export const PLANKS = "#d9c293";
export const PLANKS_SHADED = "#a98f63";
export const SOOT = "#6f5b41";
/** The sails of ships and mills. */
export const CLOTH = "#f4ecd6";

/** The green copper on the domes and spires of the greatest buildings, in the light and in the shade. */
export const COPPER = ["#b9cbb9", "#7c9587"] as const;
/** The paving of a court, and its lawn. */
export const COURT = "#ebe0c2";
export const LAWN = "#cbd696";

type RoofKind = Plan["manners"][number]["roof"];
/** Each kind of roof in some shades, on the side the light falls on and on the other. */
export const ROOFS: Record<RoofKind, readonly (readonly [string, string])[]> = {
  thatch: [
    ["#dabd84", "#b8965d"],
    ["#d0b078", "#ab8a53"],
    ["#e0c792", "#c1a06a"],
    ["#c8b28c", "#a28a62"],
  ],
  tile: [
    ["#d08d6b", "#aa654c"],
    ["#d89d79", "#b4745a"],
    ["#c37d5f", "#9b5843"],
    ["#dba684", "#b98066"],
  ],
  slate: [
    ["#b5b2a9", "#8b8a84"],
    ["#a7a8a5", "#7e8080"],
    ["#c0bcb0", "#97948b"],
    ["#adaaa6", "#858280"],
  ],
  mud: [
    ["#e5c99d", "#c7a577"],
    ["#ecd5ad", "#cfb086"],
    ["#dabc8f", "#ba986b"],
    ["#e8cfa8", "#c9aa80"],
  ],
  shingle: [
    ["#bf9d73", "#987653"],
    ["#b28f65", "#8b6a47"],
    ["#caab83", "#a48560"],
    ["#ab9a84", "#857564"],
  ],
};
/** Felt in the light and in the shade. */
export const FELT = ["#f1ead8", "#d3c8ad"] as const;

/** The red, green and blue of a colour like "#efe8cd". */
export const rgbOf = (hex: string): readonly [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

/** A colour between two others: `t` of the way from `a` to `b`. */
export function between(a: string, b: string, t: number): string {
  const [from, to] = [rgbOf(a), rgbOf(b)];
  return `rgb(${from.map((v, i) => Math.round(v + (to[i]! - v) * t)).join(", ")})`;
}
