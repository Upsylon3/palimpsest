import {
  Resource,
  LAW_WORDS,
  SUCCESSION_LAWS,
  blazon,
  describeCause,
  describeEvent,
  displayName,
  findRanges,
  glossLine,
  reignsOf,
  settlementNameAt,
  spell,
  throneTitle,
  CONCEPTS,
  type EntityKind,
  type EntityRef,
  type Reign,
  type SentencePart,
  type SuccessionLaw,
  type World,
  type YearState,
} from "@palimpsest/core";
import type { WorldIndex } from "../../worker/index-build.js";
import { createYearStates, type YearStates } from "../../state/year-state.js";
import { childrenOf, marriagesOf, regenciesOf, spouseIn } from "../family.js";
import { provinceNameAt } from "../map-info.js";

/** One line of a page's key facts: a label and its value, a sentence whose links open pages. */
export interface Fact {
  label: string;
  value: SentencePart[];
}

/** The label of the fact that says an entity does not exist yet or no longer does. */
export const STATUS_LABEL = "Status";

const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

const ROLE_NAMES = ["Village", "Town", "City"] as const;
const FORM_NAMES = ["Chiefdom", "Kingdom", "Empire", "City-state"] as const;
const RESOURCE_NAMES: readonly (readonly [number, string])[] = [
  [Resource.Ore, "ore"],
  [Resource.Timber, "timber"],
  [Resource.Salt, "salt"],
  [Resource.Stone, "stone"],
  [Resource.Fish, "fish"],
  [Resource.Floodplain, "floodplain"],
];

/** The most links a list in a fact shows before it says "and N more". */
const LIST_MAX = 6;
/** The settlements the world's page lists. */
const LARGEST_SETTLEMENTS = 10;
/** The words a language's page shows. */
const SAMPLE_WORDS = 5;

const NO_NAME_NOUN: Partial<Record<EntityKind, string>> = {
  province: "province",
  landmass: "landmass",
  water: "sea",
  lake: "lake",
  river: "river",
  range: "mountain range",
};

/**
 * The name record id of an entity of a kind that has one, else -1: for a settlement, the name it
 * went by in `year` (its founding name without one).
 */
function nameIdOf(world: World, ref: EntityRef, year = -1): number {
  const s = world.society;
  const f = s.features;
  switch (ref.kind) {
    case "province":
      return f.province[ref.id] ?? -1;
    case "landmass":
      return f.landmass[ref.id] ?? -1;
    case "water":
      return f.waterBody[ref.id] ?? -1;
    case "lake":
      return f.lake[ref.id] ?? -1;
    case "river":
      return f.river[ref.id] ?? -1;
    case "realm":
      return s.history.realms[ref.id]?.nameId ?? -1;
    case "settlement":
      return year < 0
        ? (s.history.settlements[ref.id]?.nameId ?? -1)
        : settlementNameAt(s.history, ref.id, year);
    case "people":
      return s.peoples[ref.id]?.nameId ?? -1;
    case "language":
      return s.languages[ref.id]?.nameId ?? -1;
    case "range":
      return f.range[ref.id] ?? -1;
    case "character":
      return s.history.characters[ref.id]?.nameId ?? -1;
    case "dynasty":
      return s.history.dynasties[ref.id]?.nameId ?? -1;
    case "religion":
      return s.history.religions[ref.id]?.nameId ?? -1;
    case "landmark":
      return s.history.landmarks[ref.id]?.nameId ?? -1;
    default:
      return -1;
  }
}

/** The year the name of an entity was coined, or null when it has none. */
function coinedYearOf(world: World, ref: EntityRef, year = -1): number | null {
  const id = nameIdOf(world, ref, year);
  const record = id >= 0 ? world.society.names[id] : undefined;
  return record === undefined ? null : record.coinedYear;
}

/**
 * What a page or a link calls an entity in `year`: `displayName`, except that a province or a
 * feature is not named before the year its name was coined ("Unnamed province", "Unnamed river").
 * A province goes through `provinceNameAt`, so nothing shows a province name before it exists.
 */
export function titleOf(world: World, ref: EntityRef, year: number): string {
  return capitalise(plainTitle(world, ref, year));
}

/** The text with its first letter in capitals ("the founding of a realm" is a page's title as "The founding ..."). */
function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Capitalises the start of a fact's value, the start of a cell, whether it is text or a link. */
function capitaliseValue(value: SentencePart[]): SentencePart[] {
  const first = value[0];
  if (first === undefined) return value;
  const head =
    typeof first === "string" ? capitalise(first) : { ...first, text: capitalise(first.text) };
  return [head, ...value.slice(1)];
}

/** `titleOf` as it stands in a running sentence, before any capital. */
function plainTitle(world: World, ref: EntityRef, year: number): string {
  if (ref.kind === "province") {
    return provinceNameAt(world, ref.id, year) ?? "Unnamed province";
  }
  const noun = NO_NAME_NOUN[ref.kind];
  if (noun !== undefined) {
    const coined = coinedYearOf(world, ref);
    if (coined === null || coined > year) return `Unnamed ${noun}`;
  }
  return displayName(world, ref, year);
}

/** The meaning of an entity's name (`'white ford' in Old Tessic`) once it is named, else null. */
export function nameLine(world: World, ref: EntityRef, year: number): string | null {
  const coined = coinedYearOf(world, ref, year);
  if (coined === null || coined > year) return null;
  return glossLine(world, nameIdOf(world, ref, year), year);
}

/** A link to an entity, named as `titleOf` names it in `year`. */
export function link(world: World, kind: EntityKind, id: number, year: number): SentencePart {
  return { ref: { kind, id }, text: plainTitle(world, { kind, id }, year) };
}

/** "A, B and C" as parts, at most `LIST_MAX` links, then "and N more". Empty: `none`. */
function linkList(
  world: World,
  kind: EntityKind,
  ids: readonly number[],
  year: number,
  none = "None",
): SentencePart[] {
  if (ids.length === 0) return [none];
  const shown = ids.slice(0, LIST_MAX);
  const out: SentencePart[] = [];
  shown.forEach((id, i) => {
    if (i > 0) out.push(i === shown.length - 1 && ids.length === shown.length ? " and " : ", ");
    out.push(link(world, kind, id, year));
  });
  if (ids.length > shown.length) out.push(` and ${ids.length - shown.length} more`);
  return out;
}

/** Whether the world has a record for the entity: a page for an id that has none says so. */
function recordExists(world: World, ref: EntityRef): boolean {
  const h = world.society.history;
  const g = world.geography;
  switch (ref.kind) {
    case "world":
      return true;
    case "realm":
      return h.realms[ref.id] !== undefined;
    case "settlement":
      return h.settlements[ref.id] !== undefined;
    case "people":
      return world.society.peoples[ref.id] !== undefined;
    case "language":
      return world.society.languages[ref.id] !== undefined;
    case "war":
      return h.wars[ref.id] !== undefined;
    case "event":
      return h.events[ref.id] !== undefined;
    case "province":
      return world.provinces.provinces[ref.id] !== undefined;
    case "landmass":
      return g.landmasses[ref.id] !== undefined;
    case "water":
      return g.waterBodies[ref.id] !== undefined;
    case "lake":
      return g.hydrology.lakes.some((l) => l.id === ref.id);
    case "river":
      return g.hydrology.rivers.some((r) => r.id === ref.id);
    case "range":
      return world.society.features.range[ref.id] !== undefined;
    case "character":
      return h.characters[ref.id] !== undefined;
    case "dynasty":
      return h.dynasties[ref.id] !== undefined;
    case "religion":
      return h.religions[ref.id] !== undefined;
    case "landmark":
      return h.landmarks[ref.id] !== undefined;
    case "route":
      return h.routes[ref.id] !== undefined;
    case "epidemic":
      return h.epidemics[ref.id] !== undefined;
    case "innovation":
      return h.innovations[ref.id] !== undefined;
  }
}

/** The states of the last years of ended entities, kept per world so a page does not replay the log each time. */
const pastStates = new WeakMap<World, YearStates>();
function stateOf(world: World, year: number): YearState {
  let at = pastStates.get(world);
  if (at === undefined) pastStates.set(world, (at = createYearStates(world)));
  return at(year);
}

/**
 * The span of an entity's life: the year it was founded, born, begun, opened or first appeared,
 * and the year it ended, died out, closed or fell into ruin (-1 while it lasts); null for an
 * entity with no life span (a feature, the world, an event) or no record. An innovation that never
 * appeared has none either.
 */
function spanOf(world: World, ref: EntityRef): [number, number] | null {
  const h = world.society.history;
  switch (ref.kind) {
    case "realm": {
      const r = h.realms[ref.id];
      return r === undefined ? null : [r.founded, r.ended];
    }
    case "settlement": {
      const s = h.settlements[ref.id];
      return s === undefined ? null : [s.founded, s.abandoned];
    }
    case "people": {
      const p = world.society.peoples[ref.id];
      return p === undefined ? null : [p.founded, p.ended];
    }
    case "language": {
      const l = world.society.languages[ref.id];
      return l === undefined ? null : [l.born, -1];
    }
    case "war": {
      const w = h.wars[ref.id];
      return w === undefined ? null : [w.started, w.ended];
    }
    case "character": {
      const c = h.characters[ref.id];
      return c === undefined ? null : [c.born, c.died];
    }
    case "dynasty": {
      const d = h.dynasties[ref.id];
      return d === undefined ? null : [d.founded, d.extinct];
    }
    case "religion": {
      const r = h.religions[ref.id];
      return r === undefined ? null : [r.founded, r.ended];
    }
    case "landmark": {
      const l = h.landmarks[ref.id];
      return l === undefined ? null : [l.begun, l.ruined];
    }
    case "route": {
      const r = h.routes[ref.id];
      return r === undefined ? null : [r.opened, r.closed];
    }
    case "epidemic": {
      const e = h.epidemics[ref.id];
      return e === undefined ? null : [e.began, e.ended];
    }
    case "innovation": {
      const x = h.innovations[ref.id];
      return x === undefined || x.year < 0 ? null : [x.year, -1];
    }
    default:
      return null;
  }
}

/** The kinds that have a life span when they have a record. */
const LIVED: ReadonlySet<EntityKind> = new Set([
  "realm",
  "settlement",
  "people",
  "language",
  "war",
  "character",
  "dynasty",
  "religion",
  "landmark",
  "route",
  "epidemic",
  "innovation",
]);

/** Whether an entity has been founded, born or begun by `year`: only those can be linked to in a fact. */
export function existsAt(world: World, ref: EntityRef, year: number): boolean {
  if (ref.kind === "event") return world.society.history.events[ref.id] !== undefined;
  const span = spanOf(world, ref);
  if (span !== null) return span[0] <= year;
  // A feature, a province or the world always exists; a kind with a life span but no span (no
  // record, or an innovation that never appeared) never does.
  return !LIVED.has(ref.kind);
}

type Life =
  | { phase: "timeless" }
  | { phase: "unborn"; from: number }
  | { phase: "alive"; from: number }
  | { phase: "ended"; from: number; at: number };

/** Where `year` falls in the life of an entity: before it, in it, after it, or it has none. */
export function lifeOf(world: World, ref: EntityRef, year: number): Life {
  const span = spanOf(world, ref);
  if (span === null) return { phase: "timeless" };
  const [from, end] = span;
  if (year < from) return { phase: "unborn", from };
  if (end >= 0 && end <= year) return { phase: "ended", from, at: end };
  return { phase: "alive", from };
}

/** What a status says before an entity's life, by kind ("Not yet founded — founded in Year N"). */
const NOT_YET: Partial<Record<EntityKind, (from: number) => string>> = {
  war: (y) => `Not yet begun — begins in Year ${y}`,
  character: (y) => `Not yet born — born in Year ${y}`,
  landmark: (y) => `Not yet begun — begun in Year ${y}`,
  route: (y) => `Not yet opened — opens in Year ${y}`,
  epidemic: (y) => `Not yet broken out — breaks out in Year ${y}`,
  innovation: (y) => `Not yet known — first appears in Year ${y}`,
};

/** What a status says after an entity's life, by kind ("Ended in Year N"). */
const NO_LONGER: Partial<Record<EntityKind, (at: number) => string>> = {
  settlement: (y) => `Abandoned in Year ${y}`,
  character: (y) => `Died in Year ${y}`,
  dynasty: (y) => `Died out in Year ${y}`,
  landmark: (y) => `In ruins since Year ${y}`,
  route: (y) => `Closed in Year ${y}`,
};

function statusFact(ref: EntityRef, life: Life): Fact | null {
  if (life.phase === "unborn") {
    const say = NOT_YET[ref.kind] ?? ((y: number) => `Not yet founded — founded in Year ${y}`);
    return { label: STATUS_LABEL, value: [say(life.from)] };
  }
  if (life.phase === "ended") {
    const say = NO_LONGER[ref.kind] ?? ((y: number) => `Ended in Year ${y}`);
    return { label: STATUS_LABEL, value: [say(life.at)] };
  }
  return null;
}

const sum = (values: ArrayLike<number>, ids: readonly number[]): number => {
  let total = 0;
  for (const id of ids) total += values[id] ?? 0;
  return total;
};

/** The provinces whose `owner` is `realm` in `state`, ascending. */
function provincesOf(state: YearState, test: (p: number) => boolean): number[] {
  const out: number[] = [];
  for (let p = 0; p < state.provinceOwner.length; p++) if (test(p)) out.push(p);
  return out;
}

/** The realm that rules a province in `state` (alive), or -1. */
function rulerOf(state: YearState, province: number): number {
  const owner = state.provinceOwner[province] ?? -1;
  return owner >= 0 && state.realmAlive[owner] === 1 ? owner : -1;
}

/** A law of succession in plain words, after its name. */
const LAW_PLAIN: Record<SuccessionLaw, string> = {
  "agnatic-seniority": "the eldest man of the house inherits",
  "agnatic-primogeniture": "the eldest son inherits",
  "male-preference": "the eldest son inherits, or else the eldest daughter",
  partible: "the realm is shared among the sons",
  elective: "the great families choose the next ruler",
};

/** A realm linked by its bare name, as a ruler's title names it ("King of Grogrima"). */
export function realmBare(world: World, id: number): SentencePart {
  const r = world.society.history.realms[id]!;
  return { ref: { kind: "realm", id }, text: world.society.names[r.nameId]?.text ?? `Realm ${id}` };
}

/** "Year 1204 to 1261", or "since Year 1204" for what still holds in `year`. */
function yearsText(from: number, end: number, year: number): string {
  return end < 0 || end > year ? `since Year ${from}` : `Year ${from} to ${end}`;
}

/** "King of Grogrima (Year 1204 to 1261)", titled as the realm stood in `year` or at the end. */
export function reignTitle(world: World, reign: Reign, year: number): SentencePart[] {
  const h = world.society.history;
  const at = reign.end >= 0 && reign.end < year ? reign.end : year;
  return [
    `${throneTitle(h, reign, at)} of `,
    realmBare(world, reign.realm),
    ` (${yearsText(reign.start, reign.end, year)})`,
  ];
}

/** Parts joined by `glue`. */
function joined(lists: readonly SentencePart[][], glue: string): SentencePart[] {
  return lists.flatMap((list, i) => (i === 0 ? list : [glue, ...list]));
}

function characterFacts(world: World, ref: EntityRef, life: Life, s: YearState): Fact[] {
  const h = world.society.history;
  const c = h.characters[ref.id]!;
  const year = s.year;
  const out: Fact[] = [];
  const born: SentencePart[] = [c.born < 0 ? "Before Year 0" : `Year ${c.born}`];
  if (c.birthProvince >= 0) {
    born.push(", in ", link(world, "province", c.birthProvince, Math.max(0, c.born)));
  }
  out.push({ label: "Born", value: born });
  if (life.phase === "ended") out.push({ label: "Age at death", value: [`${c.died - c.born}`] });
  else out.push({ label: "Age", value: [`${year - c.born}`] });
  if (c.dynasty >= 0 && existsAt(world, { kind: "dynasty", id: c.dynasty }, year)) {
    out.push({ label: "House", value: [link(world, "dynasty", c.dynasty, year)] });
  }
  if (c.people >= 0) out.push({ label: "People", value: [link(world, "people", c.people, year)] });
  const reigns = reignsOf(h, ref.id).filter((r) => r.start <= year);
  if (reigns.length > 0) {
    out.push({
      label: reigns.length === 1 ? "Title" : "Titles",
      value: joined(
        reigns.map((r) => [
          ...reignTitle(world, r, year),
          ...(r.regent >= 0 && r.start <= year
            ? [
                ", under the regency of ",
                link(world, "character", r.regent, year),
                r.regencyEnd >= 0 && r.regencyEnd <= year ? ` until Year ${r.regencyEnd}` : "",
              ]
            : []),
        ]),
        "; ",
      ),
    });
  }
  const regencies = regenciesOf(h, ref.id).filter((r) => r.start <= year);
  if (regencies.length > 0) {
    out.push({
      label: "Regent",
      value: joined(
        regencies.map((r) => [
          "of ",
          realmBare(world, r.realm),
          " for ",
          link(world, "character", r.ruler, year),
          ` (${yearsText(r.start, r.regencyEnd, year)})`,
        ]),
        "; ",
      ),
    });
  }
  for (const [label, id] of [
    ["Father", c.father],
    ["Mother", c.mother],
  ] as const) {
    if (id >= 0) out.push({ label, value: [link(world, "character", id, year)] });
  }
  const marriages = marriagesOf(h, ref.id).filter((m) => m.year <= year);
  if (marriages.length > 0) {
    out.push({
      label: marriages.length === 1 ? "Consort" : "Consorts",
      value: joined(
        marriages.map((m) => [
          link(world, "character", spouseIn(m, ref.id), year),
          ` (married Year ${m.year})`,
        ]),
        ", ",
      ),
    });
  }
  const children = childrenOf(h, ref.id).filter((k) => h.characters[k]!.born <= year);
  if (children.length > 0) {
    out.push({ label: "Children", value: linkList(world, "character", children, year) });
  }
  if (c.traits.length > 0) out.push({ label: "Traits", value: [c.traits.join(", ")] });
  return out;
}

function dynastyFacts(world: World, ref: EntityRef, s: YearState): Fact[] {
  const h = world.society.history;
  const d = h.dynasties[ref.id]!;
  const year = s.year;
  const members = h.characters.filter((c) => c.dynasty === ref.id && c.born <= year);
  const living = members.filter((c) => c.died < 0 || c.died > year).length;
  const ruling = h.realms
    .map((_, r) => r)
    .filter((r) => {
      const ruler = s.realmAlive[r] === 1 ? (s.realmRuler[r] ?? -1) : -1;
      return ruler >= 0 && h.characters[ruler]?.dynasty === ref.id;
    });
  const branches = h.dynasties.filter((b) => b.parent === ref.id && b.founded <= year);
  const out: Fact[] = [
    { label: "Founder", value: [link(world, "character", d.founder, year)] },
    { label: "Seat", value: [link(world, "settlement", d.seat, year)] },
    { label: "Founded", value: [`Year ${d.founded}`] },
    { label: "Arms", value: [blazon(d.arms)] },
  ];
  if (d.parent >= 0) {
    out.push({ label: "Senior line", value: [link(world, "dynasty", d.parent, year)] });
  }
  if (branches.length > 0) {
    out.push({
      label: "Cadet branches",
      value: linkList(
        world,
        "dynasty",
        branches.map((b) => b.id),
        year,
      ),
    });
  }
  out.push({ label: "Members", value: [`${members.length}, ${living} living`] });
  if (ruling.length > 0)
    out.push({ label: "Rules", value: linkList(world, "realm", ruling, year) });
  return out;
}

function realmFacts(world: World, ref: EntityRef, s: YearState): Fact[] {
  const r = world.society.history.realms[ref.id]!;
  const year = s.year;
  const owned = provincesOf(s, (p) => s.provinceOwner[p] === ref.id);
  const capital = s.realmCapital[ref.id] ?? -1;
  const peoples = [...new Set(owned.map((p) => s.provincePeople[p]!).filter((p) => p >= 0))];
  const ruler = s.realmRuler[ref.id] ?? -1;
  const regent = s.realmRegent[ref.id] ?? -1;
  const law = SUCCESSION_LAWS[s.realmLaw[ref.id] ?? -1];
  return [
    { label: "Form", value: [FORM_NAMES[s.realmGovernment[ref.id]!] ?? "Chiefdom"] },
    ...(ruler >= 0 ? [{ label: "Ruler", value: [link(world, "character", ruler, year)] }] : []),
    ...(regent >= 0 ? [{ label: "Regent", value: [link(world, "character", regent, year)] }] : []),
    ...(law === undefined
      ? []
      : [{ label: "Succession", value: [`${LAW_WORDS[law]}: ${LAW_PLAIN[law]}`] }]),
    {
      label: "Capital",
      value: capital >= 0 ? [link(world, "settlement", capital, year)] : ["None"],
    },
    {
      label: "Provinces",
      value: [
        `${owned.length}`,
        ...(owned.length > 0 ? [": "] : []),
        ...linkList(world, "province", owned, year, ""),
      ],
    },
    { label: "Population", value: [grouped.format(sum(s.provincePopulation, owned))] },
    { label: "Peoples ruled", value: linkList(world, "people", peoples, year) },
    { label: "Founded", value: [`Year ${r.founded}`] },
  ];
}

/** The resources present in a province, from its cells. */
function resourcesOf(world: World, province: number): string[] {
  let bits = 0;
  for (const cell of world.provinces.provinces[province]!.cells)
    bits |= world.land.resources[cell]!;
  return RESOURCE_NAMES.filter(([bit]) => (bits & bit) !== 0).map(([, name]) => name);
}

function provinceFacts(world: World, ref: EntityRef, s: YearState): Fact[] {
  const year = s.year;
  const province = world.provinces.provinces[ref.id]!;
  const facts: Fact[] = [];
  const coined = coinedYearOf(world, ref);
  if (coined === null) facts.push({ label: "Name", value: ["Unnamed — never named"] });
  else if (coined > year)
    facts.push({ label: "Name", value: [`Unnamed — named in Year ${coined}`] });
  const people = s.provincePeople[ref.id]!;
  const ruler = rulerOf(s, ref.id);
  const settlements = world.society.history.settlements
    .filter((x) => x.province === ref.id && x.founded <= year && s.settlementAlive[x.id] === 1)
    .sort((a, b) => s.settlementPopulation[b.id]! - s.settlementPopulation[a.id]! || a.id - b.id)
    .map((x) => x.id);
  const resources = resourcesOf(world, ref.id);
  facts.push(
    {
      label: "People",
      value: people >= 0 ? [link(world, "people", people, year)] : ["Uninhabited"],
    },
    {
      label: "Realm",
      value: ruler >= 0 ? [link(world, "realm", ruler, year)] : [people >= 0 ? "No realm" : "None"],
    },
    { label: "Population", value: [grouped.format(s.provincePopulation[ref.id]!)] },
    { label: "Area", value: [`${grouped.format(province.areaKm2)} km²`] },
    {
      label: "Settlements",
      value: [
        `${settlements.length}`,
        ...(settlements.length > 0 ? [": "] : []),
        ...linkList(world, "settlement", settlements, year, ""),
      ],
    },
    {
      label: "Resources",
      value: [resources.length > 0 ? resources.join(", ") : "None"],
    },
  );
  return facts;
}

function settlementFacts(world: World, ref: EntityRef, s: YearState, life: Life): Fact[] {
  const x = world.society.history.settlements[ref.id]!;
  const year = s.year;
  const living = life.phase === "alive";
  const ruler = rulerOf(s, x.province);
  const here = s.provincePeople[x.province] ?? -1;
  const facts: Fact[] = [];
  if (living) {
    facts.push(
      { label: "Role", value: [ROLE_NAMES[s.settlementRole[ref.id]!] ?? "Village"] },
      { label: "Population", value: [grouped.format(s.settlementPopulation[ref.id]!)] },
    );
  } else {
    facts.push({
      label: "Role",
      value: [`Ruins of a ${(ROLE_NAMES[s.settlementRole[ref.id]!] ?? "Village").toLowerCase()}`],
    });
  }
  // The names it went by before the one it has in `year`, each until the year it was dropped.
  const before = x.names.filter((_, i) => i + 1 < x.names.length && x.names[i + 1]!.year <= year);
  if (before.length > 0) {
    const text = before
      .map(
        (n, i) =>
          `${world.society.names[n.nameId]?.text ?? "?"} (until Year ${x.names[i + 1]!.year})`,
      )
      .join(", ");
    facts.push({ label: "Formerly", value: [text] });
  }
  facts.push(
    { label: "Province", value: [link(world, "province", x.province, year)] },
    {
      label: "Realm",
      value: ruler >= 0 ? [link(world, "realm", ruler, year)] : [here >= 0 ? "No realm" : "None"],
    },
    { label: "People", value: [link(world, "people", here >= 0 ? here : x.people, year)] },
    { label: "Founded", value: [`Year ${x.founded}`] },
  );
  if (life.phase === "ended") {
    facts.push({ label: "Abandoned", value: [`Year ${x.abandoned}`] });
  }
  return facts;
}

function peopleFacts(world: World, ref: EntityRef, s: YearState): Fact[] {
  const p = world.society.peoples[ref.id]!;
  const year = s.year;
  const held = provincesOf(s, (q) => s.provincePeople[q] === ref.id);
  const daughters = world.society.peoples
    .filter((q) => q.parent === ref.id && q.founded <= year)
    .map((q) => q.id);
  return [
    { label: "Language", value: [link(world, "language", p.languageId, year)] },
    { label: "Homeland", value: [link(world, "province", p.originProvince, year)] },
    { label: "Provinces held", value: [`${held.length}`] },
    { label: "Population", value: [grouped.format(sum(s.provincePopulation, held))] },
    {
      label: "Parent",
      value: p.parent >= 0 ? [link(world, "people", p.parent, year)] : ["None — a founding people"],
    },
    { label: "Daughters", value: linkList(world, "people", daughters, year) },
    { label: "Founded", value: [`Year ${p.founded}`] },
  ];
}

/** The first words of a language, in the order of the concept list: the same every time. */
function sampleWords(world: World, id: number): string[] {
  const language = world.society.languages[id]!;
  const words: string[] = [];
  for (const concept of CONCEPTS) {
    const root = language.lexicon[concept.id];
    if (root === undefined) continue;
    words.push(`${spell(root.split("+"), language.orthography)} '${concept.gloss}'`);
    if (words.length === SAMPLE_WORDS) break;
  }
  return words;
}

function languageFacts(world: World, ref: EntityRef, year: number): Fact[] {
  const l = world.society.languages[ref.id]!;
  const speakers = world.society.peoples
    .filter((p) => p.languageId === ref.id && p.founded <= year)
    .map((p) => p.id);
  const daughters = world.society.languages
    .filter((d) => d.parent === ref.id && d.born <= year)
    .map((d) => d.id);
  return [
    {
      label: "Parent",
      value:
        l.parent >= 0 ? [link(world, "language", l.parent, year)] : ["None — a founding language"],
    },
    { label: "Daughters", value: linkList(world, "language", daughters, year) },
    { label: "Spoken by", value: linkList(world, "people", speakers, year) },
    { label: "Sample words", value: [sampleWords(world, ref.id).join(", ")] },
    { label: "Began", value: [`Year ${l.born}`] },
  ];
}

const OUTCOME_TEXT = {
  attacker: "Won by the attacker",
  defender: "Won by the defender",
  "white-peace": "A white peace",
  ongoing: "Ongoing",
} as const;

function warFacts(world: World, index: WorldIndex, ref: EntityRef, year: number): Fact[] {
  const w = world.society.history.wars[ref.id]!;
  const events = subjectEvents(index, ref)
    .map((id) => world.society.history.events[id]!)
    .filter((e) => e.year <= year);
  const battles = events.filter((e) => e.type === "battle").length;
  const taken = [
    ...new Set(events.filter((e) => e.type === "province-conquered").map((e) => e.province)),
  ];
  const over = w.ended >= 0 && w.ended <= year;
  return [
    {
      label: "Belligerents",
      value: [
        link(world, "realm", w.attacker, year),
        " against ",
        link(world, "realm", w.defender, year),
      ],
    },
    {
      label: "Years",
      value: [over ? `Year ${w.started} to Year ${w.ended}` : `Since Year ${w.started}`],
    },
    { label: "Battles", value: [`${battles}`] },
    { label: "Outcome", value: [over ? OUTCOME_TEXT[w.outcome] : "Ongoing"] },
    { label: "Provinces transferred", value: linkList(world, "province", taken, year) },
  ];
}

function eventFacts(world: World, ref: EntityRef, viewed: number): Fact[] {
  const e = world.society.history.events[ref.id]!;
  const facts: Fact[] = [];
  if (viewed < e.year) {
    facts.push({ label: STATUS_LABEL, value: [`This happens later, in Year ${e.year}.`] });
  }
  facts.push(
    { label: "What", value: describeEvent(world, e) },
    { label: "Year", value: [`Year ${e.year}`] },
  );
  if (e.province >= 0)
    facts.push({ label: "Place", value: [link(world, "province", e.province, e.year)] });
  if (e.causes.length === 0) facts.push({ label: "Because", value: ["No cause is recorded."] });
  for (const cause of e.causes) {
    facts.push({ label: "Because", value: describeCause(world, cause, e.year, e.id) });
  }
  return facts;
}

function featureFacts(world: World, ref: EntityRef, year: number): Fact[] {
  const facts: Fact[] = [];
  const coined = coinedYearOf(world, ref);
  if (coined === null) facts.push({ label: "Name", value: ["Unnamed — never named"] });
  else if (coined > year)
    facts.push({ label: "Name", value: [`Unnamed — named in Year ${coined}`] });
  else {
    const record = world.society.names[nameIdOf(world, ref)]!;
    const by =
      record.coinedBy >= 0 && existsAt(world, { kind: "people", id: record.coinedBy }, year)
        ? [" by the ", link(world, "people", record.coinedBy, year)]
        : [];
    facts.push({ label: "Named", value: [`Year ${record.coinedYear}`, ...by] });
  }
  const g = world.geography;
  switch (ref.kind) {
    case "landmass": {
      const m = g.landmasses[ref.id]!;
      facts.push(
        { label: "Kind", value: [m.kind] },
        { label: "Area", value: [`${grouped.format(m.areaKm2)} km²`] },
      );
      break;
    }
    case "water": {
      const b = g.waterBodies[ref.id]!;
      facts.push(
        { label: "Kind", value: [b.kind] },
        { label: "Area", value: [`${grouped.format(b.areaKm2)} km²`] },
      );
      break;
    }
    case "lake": {
      const l = g.hydrology.lakes.find((x) => x.id === ref.id);
      if (l === undefined) break;
      facts.push(
        { label: "Surface height", value: [`${grouped.format(l.surface)} m`] },
        { label: "Inflow", value: [`${grouped.format(l.inflow)} m³/s`] },
        {
          label: "Drains",
          value: [l.endorheic ? "Nowhere (it has no outlet)" : "Through an outlet"],
        },
      );
      break;
    }
    case "river": {
      const r = g.hydrology.rivers.find((x) => x.id === ref.id);
      if (r === undefined) break;
      const ends = { sea: "the sea", lake: "a lake", river: "another river", basin: "a dry basin" };
      facts.push(
        { label: "Discharge", value: [`${grouped.format(r.dischargeAtEnd)} m³/s`] },
        { label: "Ends in", value: [ends[r.endsIn]] },
      );
      break;
    }
  }
  return facts;
}

function worldFacts(world: World, s: YearState): Fact[] {
  const h = world.society.history;
  const year = s.year;
  const alivePeoples = world.society.peoples.filter((p) => s.peopleAlive[p.id] === 1).length;
  const foundedPeoples = world.society.peoples.filter((p) => p.founded <= year).length;
  const realms = h.realms.filter((r) => s.realmAlive[r.id] === 1).map((r) => r.id);
  const largest = h.settlements
    .filter((x) => x.founded <= year && s.settlementAlive[x.id] === 1)
    .sort((a, b) => s.settlementPopulation[b.id]! - s.settlementPopulation[a.id]! || a.id - b.id)
    .slice(0, LARGEST_SETTLEMENTS);
  const declared = h.wars.filter((w) => w.started <= year);
  const ended = declared.filter((w) => w.ended >= 0 && w.ended <= year).length;
  const largestValue: SentencePart[] = [];
  largest.forEach((x, i) => {
    if (i > 0) largestValue.push("\n");
    largestValue.push(
      link(world, "settlement", x.id, year),
      ` — ${grouped.format(s.settlementPopulation[x.id]!)}`,
    );
  });
  return [
    { label: "History", value: [`${h.years} years, from Year 0 to Year ${h.years}`] },
    { label: "Peoples", value: [`${alivePeoples} alive, ${foundedPeoples} founded so far`] },
    {
      label: "Realms",
      value: [
        `${realms.length}`,
        ...(realms.length > 0 ? [": "] : []),
        ...linkList(world, "realm", realms, year, ""),
      ],
    },
    {
      label: "Largest settlements",
      value: largest.length > 0 ? largestValue : ["None yet"],
    },
    {
      label: "Wars",
      value: [`${declared.length} declared, ${declared.length - ended} under way, ${ended} ended`],
    },
  ];
}

/**
 * The key facts of a page at the year of `state`, as sentences whose refs open pages. An entity
 * with a life span says only "Not yet founded" before it (or "Not yet begun" for a war), and
 * after it says it ended and then gives the facts of its last year. A fact only links entities
 * that exist by the year it speaks of.
 */
export function keyFacts(
  world: World,
  index: WorldIndex,
  ref: EntityRef,
  state: YearState,
): Fact[] {
  if (!recordExists(world, ref)) {
    return [{ label: STATUS_LABEL, value: ["Nothing is known of this."] }];
  }
  const life = lifeOf(world, ref, state.year);
  const status = statusFact(ref, life);
  if (life.phase === "unborn") return status === null ? [] : [status];
  // After the end the facts are those of the last year of life.
  const s = life.phase === "ended" ? stateOf(world, Math.max(life.from, life.at - 1)) : state;
  const facts = ((): Fact[] => {
    switch (ref.kind) {
      case "realm":
        return realmFacts(world, ref, s);
      case "province":
        return provinceFacts(world, ref, state);
      case "settlement":
        return settlementFacts(world, ref, s, life);
      case "people":
        return peopleFacts(world, ref, s);
      case "language":
        return languageFacts(world, ref, state.year);
      case "war":
        return warFacts(world, index, ref, state.year);
      case "event":
        return eventFacts(world, ref, state.year);
      case "world":
        return worldFacts(world, state);
      case "landmass":
      case "water":
      case "lake":
      case "river":
      case "range":
        return featureFacts(world, ref, state.year);
      case "character":
        return characterFacts(world, ref, life, s);
      case "dynasty":
        return dynastyFacts(world, ref, s);
      default:
        // Faiths, landmarks, routes, epidemics and innovations: their events tell their story
        // until their own facts are added.
        return [];
    }
  })();
  const told = facts.map((f) =>
    f.label === "Sample words" ? f : { ...f, value: capitaliseValue(f.value) },
  );
  return status === null ? told : [status, ...told];
}

/**
 * The events of a subject, as ascending event ids. Realms, settlements, provinces, peoples and
 * wars have a row in the index; a language lists the founding and splitting of the peoples that
 * speak it; the world lists the notable events; an event is its own; a landmass, water, lake or
 * river has none (its page says who named it and when).
 */
export function subjectEvents(index: WorldIndex, ref: EntityRef): number[] {
  const row = (csr: { start: Int32Array; items: Int32Array }): number[] => {
    if (ref.id < 0 || ref.id + 1 >= csr.start.length) return [];
    return Array.from(csr.items.subarray(csr.start[ref.id]!, csr.start[ref.id + 1]!));
  };
  switch (ref.kind) {
    case "realm":
      return row(index.byRealm);
    case "settlement":
      return row(index.bySettlement);
    case "province":
      return row(index.byProvince);
    case "people":
      return row(index.byPeople);
    case "war":
      return row(index.byWar);
    case "language":
      return row(index.byLanguage);
    case "character":
      return row(index.byCharacter);
    case "dynasty":
      return row(index.byDynasty);
    case "religion":
      return row(index.byReligion);
    case "landmark":
      return row(index.byLandmark);
    case "route":
      return row(index.byRoute);
    case "epidemic":
      return row(index.byEpidemic);
    case "innovation":
      return row(index.byInnovation);
    case "world":
      return Array.from(index.notable);
    case "event":
      return [ref.id];
    default:
      return [];
  }
}

/** The map point of an entity, km, for a page to pan the map to; null when it is no place. */
export function placeOf(
  world: World,
  ref: EntityRef,
  state: YearState,
): { x: number; y: number } | null {
  const mesh = world.geography.mesh;
  const h = world.society.history;
  const at = (cell: number): { x: number; y: number } | null =>
    cell >= 0 && cell < mesh.cellCount ? { x: mesh.x[cell]!, y: mesh.y[cell]! } : null;
  /** The cell of a set that lies nearest the set's mean point. */
  const middle = (cells: Iterable<number>): { x: number; y: number } | null => {
    let n = 0;
    let mx = 0;
    let my = 0;
    for (const c of cells) {
      mx += mesh.x[c]!;
      my += mesh.y[c]!;
      n++;
    }
    if (n === 0) return null;
    mx /= n;
    my /= n;
    let best = -1;
    let bestD = Infinity;
    for (const c of cells) {
      const d = (mesh.x[c]! - mx) ** 2 + (mesh.y[c]! - my) ** 2;
      if (d < bestD) {
        best = c;
        bestD = d;
      }
    }
    return at(best);
  };
  const cellsWhere = (labels: ArrayLike<number>, id: number): number[] => {
    const out: number[] = [];
    for (let c = 0; c < labels.length; c++) if (labels[c] === id) out.push(c);
    return out;
  };
  switch (ref.kind) {
    case "settlement":
      return at(h.settlements[ref.id]?.cell ?? -1);
    case "province":
      return at(world.provinces.provinces[ref.id]?.seat ?? -1);
    case "people":
      return placeOf(
        world,
        { kind: "province", id: world.society.peoples[ref.id]?.originProvince ?? -1 },
        state,
      );
    case "realm": {
      const capital = state.realmCapital[ref.id] ?? -1;
      if (capital >= 0 && state.realmAlive[ref.id] === 1) {
        return placeOf(world, { kind: "settlement", id: capital }, state);
      }
      const owned = provincesOf(state, (p) => state.provinceOwner[p] === ref.id)[0];
      if (owned !== undefined) return placeOf(world, { kind: "province", id: owned }, state);
      return at(h.events[h.realms[ref.id]?.foundingEvent ?? -1]?.cell ?? -1);
    }
    case "event": {
      const e = h.events[ref.id];
      if (e === undefined) return null;
      return at(e.cell) ?? placeOf(world, { kind: "province", id: e.province }, state);
    }
    case "landmass":
      return middle(cellsWhere(world.geography.landmassOf, ref.id));
    case "water":
      return middle(cellsWhere(world.geography.waterBodyOf, ref.id));
    case "lake":
      return middle(world.geography.hydrology.lakes.find((l) => l.id === ref.id)?.cells ?? []);
    case "river": {
      const cells = world.geography.hydrology.rivers.find((r) => r.id === ref.id)?.cells;
      return cells === undefined ? null : at(cells[Math.floor(cells.length / 2)] ?? -1);
    }
    case "range": {
      const r = findRanges(world);
      if (ref.id < 0 || ref.id + 1 >= r.start.length) return null;
      return middle(r.cells.subarray(r.start[ref.id]!, r.start[ref.id + 1]!));
    }
    case "character": {
      const province = h.characters[ref.id]?.birthProvince ?? -1;
      return placeOf(world, { kind: "province", id: province }, state);
    }
    case "dynasty":
      return placeOf(world, { kind: "settlement", id: h.dynasties[ref.id]?.seat ?? -1 }, state);
    case "religion": {
      const r = h.religions[ref.id];
      if (r === undefined) return null;
      const site = r.holySites[0];
      if (site !== undefined) return placeOf(world, { kind: "settlement", id: site }, state);
      return placeOf(world, { kind: "people", id: r.people }, state);
    }
    case "landmark":
      return at(h.landmarks[ref.id]?.cell ?? -1);
    case "route":
      return placeOf(world, { kind: "settlement", id: h.routes[ref.id]?.from ?? -1 }, state);
    case "epidemic":
      return placeOf(world, { kind: "settlement", id: h.epidemics[ref.id]?.origin ?? -1 }, state);
    case "innovation":
      return placeOf(world, { kind: "province", id: h.innovations[ref.id]?.province ?? -1 }, state);
    default:
      return null;
  }
}

/** The ids of events split at `year`: those up to it, and those after it ("Later"). */
export function splitEvents(
  world: World,
  ids: readonly number[],
  year: number,
): { past: number[]; later: number[] } {
  const events = world.society.history.events;
  return {
    past: ids.filter((id) => events[id]!.year <= year),
    later: ids.filter((id) => events[id]!.year > year),
  };
}
