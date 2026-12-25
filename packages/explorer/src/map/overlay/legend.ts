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
import { GOOD_KINDS, kindOf } from "./good-kinds.js";
import { WEALTH_STEPS } from "./palette.js";
import { STEPS, wealthSteps, type MapViewKind, type ViewColouring } from "./views.js";
import { andList } from "../../ui/pages/facts/common.js";
import { capitalise } from "../../ui/text.js";

/** The most entries a legend lists; the rest are counted. */
export const LEGEND_MAX = 8;

export interface LegendEntry {
  colour: string;
  text: string;
  /** How a people lives, when it does not farm. */
  way?: string;
  /** What the entry names, for its link; null for a step, which has no page. */
  ref: EntityRef | null;
  /** The things that `text` names one after the other, each with its page: the goods of a kind. */
  each?: { text: string; ref: EntityRef }[];
}

export interface Legend {
  entries: LegendEntry[];
  /** How many more there are than the entries listed. */
  more: number;
  /** What to say instead of entries ("No faith yet"), or null. */
  note: string | null;
}

/** The legend's heading per view (the political and the painted view have none). */
export const LEGEND_TITLES: Record<MapViewKind, string> = {
  political: "",
  painted: "",
  faith: "Faiths, by followers",
  peoples: "Peoples, by number",
  wealth: "Realms, by wealth",
  population: "People per km²",
  trade: "Routes, by main good",
};

const WEALTH_TEXT = [
  "Richest fifth",
  "Second fifth",
  "Middle fifth",
  "Fourth fifth",
  "Poorest fifth",
];

const NONE: Legend = { entries: [], more: 0, note: null };

/** The first `LEGEND_MAX` entries, the rest counted; `note` when there are none. */
function capped(entries: LegendEntry[], note: string): Legend {
  if (entries.length === 0) return { entries: [], more: 0, note };
  return {
    entries: entries.slice(0, LEGEND_MAX),
    more: Math.max(0, entries.length - LEGEND_MAX),
    note: null,
  };
}

/** The groups the provinces hold in `state` (by `groupOf`), the most people first (ties: lower id). */
function byPeople(state: YearState, groupOf: (p: number) => number): number[] {
  const people = new Map<number, number>();
  for (let p = 0; p < state.provincePopulation.length; p++) {
    const g = groupOf(p);
    if (g >= 0) people.set(g, (people.get(g) ?? 0) + state.provincePopulation[p]!);
  }
  return [...people].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([g]) => g);
}

/** A density as the legend writes it: one decimal under 10, whole above. */
function density(d: number): string {
  return d < 10 ? d.toFixed(1) : String(Math.round(d));
}

/**
 * What the colours of `view` mean in the year of `state`: the faiths or peoples the provinces
 * hold, by followers or number; the wealth steps that have a realm, richest first; the density
 * steps with their figures, densest first; the goods the open routes mainly carry, by routes.
 * The political and the painted view have no legend.
 */
export function legendOf(view: ViewColouring, world: World, state: YearState): Legend {
  const year = state.year;
  switch (view.kind) {
    case "political":
    case "painted":
      return NONE;
    case "faith":
    case "peoples": {
      const kind = view.kind === "faith" ? "religion" : "people";
      const entries = byPeople(state, (p) => view.groupOf(p)).map((id) => {
        const ref: EntityRef = { kind, id };
        const lives =
          kind === "people" ? world.society.peoples[id]!.culture.subsistence : "farming";
        return {
          colour: view.colourOf(id),
          text: capitalise(displayName(world, ref, year)),
          ...(lives === "farming" ? {} : { way: LIVES_AS[lives] }),
          ref,
        };
      });
      return capped(entries, view.kind === "faith" ? "No faith yet" : "No people yet");
    }
    case "wealth": {
      const held = new Set<number>();
      for (const s of wealthSteps(state)) if (s >= 0) held.add(s);
      const entries: LegendEntry[] = [];
      for (let s = 0; s < STEPS; s++) {
        if (held.has(s))
          entries.push({ colour: WEALTH_STEPS[s]!, text: WEALTH_TEXT[s]!, ref: null });
      }
      return capped(entries, "No realm yet");
    }
    case "population": {
      const edges = view.edges ?? [];
      let anyone = false;
      for (const n of state.provincePopulation) if (n > 0) anyone = true;
      if (edges.length === 0 || !anyone) return capped([], "No people yet");
      const entries: LegendEntry[] = [];
      for (let s = edges.length; s >= 0; s--) {
        const text =
          s === edges.length
            ? `${density(edges[s - 1]!)} or more`
            : s === 0
              ? `Under ${density(edges[0]!)}`
              : `${density(edges[s - 1]!)} to ${density(edges[s]!)}`;
        entries.push({ colour: view.colourOf(s), text, ref: null });
      }
      return capped(entries, "No people yet");
    }
    case "trade": {
      const routes = world.society.history.routes;
      // Per kind of goods, the goods that open routes carry the most of, and how many do.
      const led = GOOD_KINDS.map(() => new Map<Good, number>());
      for (let r = 0; r < routes.length; r++) {
        if (state.routeActive[r] !== 1) continue;
        const cargo = cargoAt(routes[r]!, state.year);
        const kind = led[kindOf(cargo)];
        kind?.set(cargo[0]!, (kind.get(cargo[0]!) ?? 0) + 1);
      }
      const entries = led
        .map((goods, k) => ({
          ink: GOOD_KINDS[k]!.ink,
          goods: [...goods.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g),
          routes: [...goods.values()].reduce((sum, n) => sum + n, 0),
        }))
        .filter((k) => k.routes > 0)
        .sort((a, b) => b.routes - a.routes)
        .map((k) => ({
          colour: k.ink,
          text: capitalise(andList(k.goods)),
          ref: null,
          each: k.goods.map((g, i) => ({
            text: i === 0 ? capitalise(g) : g,
            ref: { kind: "good" as const, id: GOODS.indexOf(g) },
          })),
        }));
      return capped(entries, "No trade yet");
    }
  }
}
