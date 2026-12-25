import type { Good } from "../history/goods";

/** How a craft is told of: who works at it, what they do, and how it is said to have stopped. */
export interface CraftWords {
  /** "weavers" */
  who: string;
  /** "weave cloth" */
  work: string;
  /** "looms", and what they did in the end: "fell silent". */
  shops: string;
  stopped: string;
}

export const CRAFT_WORDS: Readonly<Partial<Record<Good, CraftWords>>> = {
  arms: { who: "armourers", work: "forge arms", shops: "forges", stopped: "went cold" },
  cloth: { who: "weavers", work: "weave cloth", shops: "looms", stopped: "fell silent" },
  glass: { who: "glassblowers", work: "blow glass", shops: "glass furnaces", stopped: "went cold" },
  silk: { who: "silk weavers", work: "weave silk", shops: "silk looms", stopped: "fell silent" },
  sugar: { who: "sugar boilers", work: "boil sugar", shops: "sugar mills", stopped: "stood still" },
  paper: { who: "papermakers", work: "make paper", shops: "paper mills", stopped: "stood still" },
  porcelain: { who: "potters", work: "fire porcelain", shops: "kilns", stopped: "went cold" },
};

/** For a good that no town makes. */
const OTHER: CraftWords = {
  who: "craftsmen",
  work: "do their work",
  shops: "workshops",
  stopped: "stood empty",
};

export const craftWords = (good: Good | undefined): CraftWords =>
  (good === undefined ? undefined : CRAFT_WORDS[good]) ?? OTHER;
