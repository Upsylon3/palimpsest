import {
  GOODS,
  SettingsError,
  isRound,
  resolveSettings,
  type EntityKind,
  type EntityRef,
  type World,
  type WorldSize,
  type WorldSettingsInput,
} from "@palimpsest/core";
import { MAP_VIEWS, type MapViewKind } from "../map/overlay/views.js";
import { FIRST_STYLE, MAP_STYLES, type MapStyle } from "../map/style.js";
import type { WealthMeasure } from "../state/province-figures.js";
import { readChosen, writeChosen } from "../saves/chosen-settings.js";
import type { Recipe } from "../saves/kept-world.js";

/**
 * What a link shares: what it takes to make the world again, and what is shown of it: the year,
 * the page, the map view and its style, and the settlement seen up close.
 */
export interface SharedView extends Recipe {
  year?: number;
  page?: EntityRef;
  /** The map view; left out (and never written) for the political view, the default. */
  view?: MapViewKind;
  /** What the wealth view goes by; left out (and never written) for wealth per person, the first. */
  wealth?: WealthMeasure;
  /** How the map is drawn; left out (and never written) for the painted style, the first. */
  style?: MapStyle;
  /** The settlement whose plan is open. */
  plan?: number;
}

const PAGE_KINDS: readonly EntityKind[] = [
  "world",
  "realm",
  "province",
  "settlement",
  "people",
  "language",
  "war",
  "event",
  "landmass",
  "water",
  "lake",
  "river",
  "range",
  "volcano",
  "character",
  "dynasty",
  "religion",
  "landmark",
  "route",
  "epidemic",
  "innovation",
  "book",
  "road",
  "good",
  "treasure",
];

const WHOLE = /^(0|[1-9]\d{0,8})$/;
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,31}$/;

/**
 * The address hash of a view:
 * "#seed=…&size=…&years=…&v=…&year=…&page=realm:12&view=faith&style=classic&plan=7", with the
 * settings that were chosen, if any, after the years: "&land=0.6&peoples=12".
 */
export function encodeView(v: SharedView): string {
  const p = new URLSearchParams();
  p.set("seed", v.seed);
  p.set("size", v.size);
  p.set("years", String(v.years));
  for (const [name, value] of writeChosen(v.chosen)) p.set(name, value);
  p.set("v", v.version);
  if (v.year !== undefined) p.set("year", String(v.year));
  if (v.page !== undefined) p.set("page", `${v.page.kind}:${v.page.id}`);
  if (v.view !== undefined && v.view !== "political") p.set("view", v.view);
  if (v.view === "wealth" && v.wealth === "all") p.set("wealth", v.wealth);
  if (v.style !== undefined && v.style !== FIRST_STYLE) p.set("style", v.style);
  if (v.plan !== undefined) p.set("plan", String(v.plan));
  return `#${p.toString()}`;
}

/**
 * The view an address hash shares, or null when it shares none: a missing or invalid field (a
 * setting the core refuses, a year outside the history, an unknown page
 * kind) makes the whole link invalid. Whether the page exists is only known once the world is
 * made (`pageExists`). A map view or a style this version does not know is dropped, and the link
 * opens in the political view, painted: just what `view=painted` meant until 1.3. So is a plan that
 * is no number. A planet cannot be shown yet.
 */
export function decodeView(hash: string): SharedView | null {
  const p = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const seed = p.get("seed");
  const size = p.get("size");
  const yearsText = p.get("years");
  const version = p.get("v");
  if (seed === null || size === null || yearsText === null || version === null) return null;
  if (!WHOLE.test(yearsText) || !VERSION.test(version)) return null;
  const years = Number(yearsText);
  const chosen = readChosen(p);
  if (chosen === null) return null;
  const view: SharedView = { seed, size: size as WorldSize, years, version };
  if (isRound(view.size)) return null;
  if (Object.keys(chosen).length > 0) view.chosen = chosen;
  try {
    resolveSettings(settingsOf(view));
  } catch (e) {
    if (e instanceof SettingsError) return null;
    throw e;
  }
  const yearText = p.get("year");
  if (yearText !== null) {
    if (!WHOLE.test(yearText) || Number(yearText) > years) return null;
    view.year = Number(yearText);
  }
  const pageText = p.get("page");
  if (pageText !== null) {
    const m = /^([a-z]+):(0|[1-9]\d{0,8})$/.exec(pageText);
    if (m === null || !PAGE_KINDS.includes(m[1] as EntityKind)) return null;
    view.page = { kind: m[1] as EntityKind, id: Number(m[2]) };
  }
  const kind = MAP_VIEWS.find((x) => x.kind === p.get("view"))?.kind;
  if (kind !== undefined && kind !== "political") view.view = kind;
  if (kind === "wealth" && p.get("wealth") === "all") view.wealth = "all";
  const style = MAP_STYLES.find((x) => x.style === p.get("style"))?.style;
  if (style !== undefined && style !== FIRST_STYLE) view.style = style;
  const plan = p.get("plan");
  if (plan !== null && WHOLE.test(plan)) view.plan = Number(plan);
  return view;
}

/** The settings that make the world of a link, or a kept one, again. */
export function settingsOf({ seed, size, years, chosen }: Recipe): WorldSettingsInput {
  return { seed, size, historyYears: years, ...chosen };
}

/** Whether a shared page is one of the world's: its id is within the kind's count. */
export function pageExists(world: World, ref: EntityRef): boolean {
  const s = world.society;
  const f = s.features;
  const count: Record<EntityKind, number> = {
    world: 1,
    realm: s.history.realms.length,
    province: f.province.length,
    settlement: s.history.settlements.length,
    people: s.peoples.length,
    language: s.languages.length,
    war: s.history.wars.length,
    event: s.history.events.length,
    landmass: f.landmass.length,
    water: f.waterBody.length,
    lake: f.lake.length,
    river: f.river.length,
    range: f.range.length,
    volcano: f.volcano.length,
    character: s.history.characters.length,
    dynasty: s.history.dynasties.length,
    religion: s.history.religions.length,
    landmark: s.history.landmarks.length,
    route: s.history.routes.length,
    epidemic: s.history.epidemics.length,
    innovation: s.history.innovations.length,
    book: s.history.books.length,
    treasure: s.history.treasures.length,
    road: s.history.roads.length,
    good: GOODS.length,
  };
  return ref.id < count[ref.kind];
}

/** Puts a view in the address bar without a new history entry; null takes the hash away. */
export function showInAddress(hash: string | null): void {
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, "", `${pathname}${search}${hash ?? ""}`);
}
