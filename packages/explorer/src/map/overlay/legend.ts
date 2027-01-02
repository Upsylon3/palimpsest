import {
  cargoAt,
  displayName,
  GOODS,
  LIVES_AS,
  type EntityRef,
  type Good,
  type World,
  type YearState,
} from "@palimpsest/core";
import { capitalise } from "../../ui/text.js";
import { biomeName } from "../atlas/climate.js";
import { GOOD_KINDS, kindOf } from "./good-kinds.js";
import { DENSITY_STEPS, WEALTH_STEPS } from "./palette.js";
import { STEPS, type MapViewKind, type ViewColouring } from "./views.js";

export interface LegendEntry {
  /** What tells it from the other entries of its view, in every year (`ViewColouring.entryOf`). */
  id: number;
  colour: string;
  text: string;
  /**
   * What to add in a softer ink: how a people lives when it does not farm, how many vassals a
   * realm has, how much of the land has a climate, or that the entry the reader chose has nothing
   * in this year.
   */
  aside?: string;
  /** What the entry names, for the link to its page; null for a step, a climate and a kind of goods. */
  ref: EntityRef | null;
  /** The goods of a kind that a route mainly carries, each with its page. */
  goods?: { text: string; ref: EntityRef }[];
}

export interface Legend {
  /** Every entry, the largest first. */
  entries: LegendEntry[];
  /** What to say instead of entries ("No faith yet"), or null. */
  note: string | null;
  /** What the steps say, where the entries are steps, and whether that is the same in every year; else null. */
  foot: string | null;
}

/** The legend's heading per view. */
export const LEGEND_TITLES: Record<MapViewKind, string> = {
  political: "Realms, by land",
  faith: "Faiths, by followers",
  peoples: "Peoples, by number",
  wealth: "Provinces, by wealth",
  population: "People per km²",
  trade: "Routes, by main good",
  land: "Climates, by area",
};

const WEALTH_TEXT = [
  "Richest fifth",
  "Second fifth",
  "Middle fifth",
  "Fourth fifth",
  "Poorest fifth",
];

const EMPTY: Record<MapViewKind, string> = {
  political: "No realm yet",
  faith: "No faith yet",
  peoples: "No people yet",
  wealth: "No people yet",
  population: "No people yet",
  trade: "No trade yet",
  land: "No land",
};

const FOOT: Partial<Record<MapViewKind, string>> = {
  wealth: "What people have in a year beyond the food they eat. Ranked anew each year.",
  population: "The same steps in every year",
  land: "The same in every year",
};

/** What an entry says that the reader chose and that has nothing in the year. */
const NOTHING = "none this year";

/** The entries that hold provinces, the largest by `sizeOf` its provinces first (ties: lower id). */
function ranked(
  view: ViewColouring,
  state: YearState,
  sizeOf: (province: number) => number,
): number[] {
  const sizes = new Map<number, number>();
  for (let p = 0; p < state.provinceOwner.length; p++) {
    const group = view.groupOf(p);
    if (group < 0) continue;
    const entry = view.entryOf(group);
    sizes.set(entry, (sizes.get(entry) ?? 0) + sizeOf(p));
  }
  return [...sizes].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([entry]) => entry);
}

/** A density as the legend writes it: one decimal under 10, whole above. */
function density(d: number): string {
  return d < 10 ? d.toFixed(1) : String(Math.round(d));
}

/** What a density step holds: "3.2 to 6.3", with an open end at either side. */
function stepText(edges: readonly number[], step: number): string {
  if (step === 0) return `Under ${density(edges[0]!)}`;
  if (step === edges.length) return `${density(edges[step - 1]!)} or more`;
  return `${density(edges[step - 1]!)} to ${density(edges[step]!)}`;
}

/** How much of a world's land has each climate, by biome, the most first. */
const climates = new WeakMap<World, [biome: number, share: number][]>();
function climatesOf(world: World): [biome: number, share: number][] {
  let known = climates.get(world);
  if (known === undefined) {
    const { biome, isLand } = world.geography;
    const cells = new Map<number, number>();
    let all = 0;
    for (let c = 0; c < isLand.length; c++) {
      if (isLand[c] !== 1) continue;
      cells.set(biome[c]!, (cells.get(biome[c]!) ?? 0) + 1);
      all++;
    }
    known = [...cells].map(([b, n]): [number, number] => [b, n / all]);
    climates.set(
      world,
      known.sort((a, b) => b[1] - a[1] || a[0] - b[0]),
    );
  }
  return known;
}

/** What to say of the vassals that each realm has in `state`, those of its vassals among them. */
function vassalsIn(view: ViewColouring, state: YearState): (lord: number) => string | undefined {
  const many = new Map<number, number>();
  for (let r = 0; r < state.realmAlive.length; r++) {
    const lord = state.realmAlive[r] === 1 ? view.entryOf(r) : r;
    if (lord !== r) many.set(lord, (many.get(lord) ?? 0) + 1);
  }
  return (lord) => {
    const n = many.get(lord);
    return n === undefined ? undefined : n === 1 ? "1 vassal" : `${n} vassals`;
  };
}

/**
 * What the colours of `view` mean in the year of `state`: the realms with their vassals, by land;
 * the faiths or peoples the provinces hold, by followers or number; the fifths of the provinces by
 * wealth, richest first; the density steps with their figures, densest first; the kinds of goods
 * the open routes mainly carry, by routes; the climates, by how much of the land has them. With
 * `chosen`, the entry the reader left alone in
 * colour, that one is listed in every year, even one that has nothing of it. `view` is the whole
 * view, not one that `onlyEntry` made.
 */
export function legendOf(
  view: ViewColouring,
  world: World,
  state: YearState,
  chosen: number | null = null,
): Legend {
  const { kind } = view;
  const { year } = state;
  /** An entry that names something with a page. */
  const named = (of: "realm" | "religion" | "people", id: number, aside?: string): LegendEntry => {
    const ref: EntityRef = { kind: of, id };
    const text = capitalise(displayName(world, ref, year));
    const entry: LegendEntry = { id, colour: view.colourOf(id), text, ref };
    return aside === undefined ? entry : { ...entry, aside };
  };
  /** An entry that is a step or a kind, and has no page of its own. */
  const plain = (id: number, colour: string, text: string): LegendEntry => {
    return { id, colour, text, ref: null };
  };
  let entries: LegendEntry[] = [];
  /** The entry of what the reader chose, when the year does not list it. */
  let missing: (id: number) => LegendEntry;
  switch (kind) {
    case "political": {
      const { provinces } = world.provinces;
      const vassalsOf = vassalsIn(view, state);
      entries = ranked(view, state, (p) => provinces[p]!.areaKm2).map((id) =>
        named("realm", id, vassalsOf(id)),
      );
      // It may be there all the same, in the sphere of another.
      missing = (id) =>
        named("realm", id, state.realmAlive[id] === 1 ? "a vassal this year" : NOTHING);
      break;
    }
    case "faith":
    case "peoples": {
      const of = kind === "faith" ? "religion" : "people";
      const lives = (id: number): string | undefined => {
        const by = kind === "faith" ? "farming" : world.society.peoples[id]!.culture.subsistence;
        return by === "farming" ? undefined : LIVES_AS[by];
      };
      entries = ranked(view, state, (p) => state.provincePopulation[p]!).map((id) =>
        named(of, id, lives(id)),
      );
      missing = (id) => named(of, id, NOTHING);
      break;
    }
    case "wealth": {
      const step = (id: number): LegendEntry => plain(id, WEALTH_STEPS[id]!, WEALTH_TEXT[id]!);
      const held = new Set(Array.from(state.provinceOwner, (_, p) => view.groupOf(p)));
      for (let s = 0; s < STEPS; s++) if (held.has(s)) entries.push(step(s));
      missing = (id) => ({ ...step(id), aside: NOTHING });
      break;
    }
    case "population": {
      const edges = view.edges ?? [];
      const step = (id: number): LegendEntry => plain(id, DENSITY_STEPS[id]!, stepText(edges, id));
      if (edges.length > 0 && state.provincePopulation.some((n) => n > 0))
        for (let id = edges.length; id >= 0; id--) entries.push(step(id));
      missing = (id) => ({ ...step(id), aside: NOTHING });
      break;
    }
    case "trade": {
      const { routes } = world.society.history;
      // Per kind of goods, the goods that open routes carry the most of, and how many do.
      const led = GOOD_KINDS.map(() => new Map<Good, number>());
      for (let r = 0; r < routes.length; r++) {
        if (state.routeActive[r] !== 1) continue;
        const cargo = cargoAt(routes[r]!, year);
        const goods = led[kindOf(cargo)];
        goods?.set(cargo[0]!, (goods.get(cargo[0]!) ?? 0) + 1);
      }
      const refOf = (g: Good): EntityRef => ({ kind: "good", id: GOODS.indexOf(g) });
      const entry = (id: number): LegendEntry => {
        const { name, ink, goods } = GOOD_KINDS[id]!;
        // A kind of a single good is that good, with its page.
        if (goods.length === 1) return { ...plain(id, ink, name), ref: refOf(goods[0]!) };
        const most = [...led[id]!].sort((a, b) => b[1] - a[1]);
        return { ...plain(id, ink, name), goods: most.map(([g]) => ({ text: g, ref: refOf(g) })) };
      };
      const many = led.map((goods) => [...goods.values()].reduce((sum, n) => sum + n, 0));
      entries = GOOD_KINDS.map((_, id) => id)
        .filter((id) => many[id]! > 0)
        .sort((a, b) => many[b]! - many[a]!)
        .map(entry);
      missing = (id) => ({ ...entry(id), aside: NOTHING });
      break;
    }
    case "land": {
      const climate = (id: number): LegendEntry => plain(id, view.colourOf(id), biomeName(id));
      entries = climatesOf(world).map(([id, share]) => ({
        ...climate(id),
        aside: share < 0.01 ? "under 1%" : `${Math.round(100 * share)}%`,
      }));
      missing = climate;
      break;
    }
  }
  const note = entries.length === 0 ? EMPTY[kind] : null;
  if (chosen !== null && !entries.some((e) => e.id === chosen)) entries.push(missing(chosen));
  return { entries, note, foot: note === null ? (FOOT[kind] ?? null) : null };
}
