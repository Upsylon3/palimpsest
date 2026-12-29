import type { BurialGround } from "../plan/record";
import { GOODS, type Good } from "../history/goods";
import type { HistoryEvent, WallKind } from "../history/types";
import type { Details } from "../plan/details";
import type { Family } from "../plan/families";
import type { CropKind } from "../plan/crops";
import { inside, middleOf, span, type Point } from "../plan/geometry";
import type { Way } from "../peoples/ways";
import { farmedIn, type Plan, type Work } from "../plan/plan";
import type { World } from "../world/types";
import { capitalise } from "./capitalise";
import { craftWords } from "./crafts";
import { landmarkName, type EntityRef, type SentencePart } from "./entity";
import { tellLegends } from "./legends";
import { joinList, Linker, parts, plainText, say, yearSaid, type Piece } from "./parts";
import { gateName, quarterName } from "./places";

/** Something on a plan that has a name or a reason: what a click on it tells. */
export interface PlanPlace {
  /** What it is called on the plan: "Weavers' quarter", "Market". */
  label: string;
  /** The page that tells more of it, if there is one. */
  ref: EntityRef | null;
  /** What is told of it besides its events: "The road to Ashford leaves here." */
  note: SentencePart[];
  /** The events that made it or befell it, by id. */
  events: number[];
  /** Where its name stands, metres. */
  at: Point;
  /** It is hit within so many metres of its line, or of `at` where it has none. */
  near: number;
  line: readonly Point[] | null;
  /** The first year it was there, and the first it no longer was. */
  from: number;
  until: number;
  /** Ground that other things stand on, such as a quarter: they are meant first. */
  isGround: boolean;
  /** How soon its name shows as the reader comes closer: 0 at once, 4 among the houses. */
  rank: 0 | 1 | 2 | 3 | 4;
}

const WALLED: Record<WallKind, string> = {
  palisade: "Palisade",
  stone: "Town wall",
  bastion: "Bastions",
};
const TEMPLES = ["Village temple", "Temple", "Great temple"] as const;

/** "the Weavers' quarter" as it stands on a plan: "Weavers' quarter". */
const labelled = (...name: Piece[]): string => capitalise(plainText(...name).replace(/^the /, ""));

/** A sentence that starts with a name, link or not: "The great plague of 700 …". */
function capitalised([first, ...rest]: SentencePart[]): SentencePart[] {
  if (typeof first === "string") return [capitalise(first), ...rest];
  if (first !== undefined && "ref" in first)
    return [{ ...first, text: capitalise(first.text) }, ...rest];
  return first === undefined ? [] : [first, ...rest];
}

/** The event that took a house, in a sentence about its people: "the great fire of 293". */
function lossSaid({ type, year }: HistoryEvent): Piece[] {
  const what: Partial<Record<HistoryEvent["type"], string>> = {
    fire: "the great fire",
    flood: "the flood",
    earthquake: "the earthquake",
    siege: "the siege",
    "settlement-sacked": "the sack",
    raid: "the raid",
    eruption: "the eruption",
    feud: "the feud",
  };
  return say`${what[type] ?? "the troubles"} of ${yearSaid(year)}`;
}

/** What a family of a place is known for, from its coming until a year. */
export function familyLine(
  world: World,
  plan: Plan,
  family: Family,
  until: number,
): SentencePart[] {
  const { events, years } = world.society.history;
  const w = new Linker(world, years);
  const deeds = family.deeds.filter((d) => d.year <= until);
  const fires = deeds.filter((d) => d.kind === "burned");
  const said = deeds.map(({ kind, year, event }, i): Piece[] => {
    const at = yearSaid(year);
    const loss = event >= 0 ? events.get(event) : undefined;
    switch (kind) {
      case "founded":
        return say`Among the founders, in ${at}.`;
      case "came":
        return say`Came with the newcomers in ${at}.`;
      case "mill":
        return say`Held the mill from ${at}.`;
      case "temple": {
        const temple = plan.works.find((x) => x.kind === "temple" && x.from === year);
        if (temple === undefined || isRaised(plan, temple))
          return say`Helped to raise the temple in ${at}.`;
        return say`Among the first here to follow ${w.link("religion", temple.of, "a new faith")}, in ${at}.`;
      }
      case "gate":
        return say`Kept a gate from ${at}.`;
      case "burned": {
        // All of them are told at once, where the first belongs.
        if (deeds.findIndex((d) => d.kind === "burned") !== i) return [];
        const all = joinList(
          fires.map((d) =>
            parts(
              d.event >= 0 ? lossSaid(events.get(d.event)!) : say`a fire of ${yearSaid(d.year)}`,
            ),
          ),
        );
        return say`Lost their house in ${all}, and built it again${fires.length > 1 ? " each time" : ""}.`;
      }
      case "died-out": {
        const grave = plan.works.find((x) => x.kind === "graves" && x.from === year);
        return say`The last of them died of ${w.link("epidemic", grave?.of, "a sickness")} in ${at}.`;
      }
      case "left":
        return loss === undefined ? say`Left in ${at}.` : say`Left after ${lossSaid(loss)}.`;
    }
  });
  return parts(...said.filter((s) => s.length > 0).map((s, i) => (i === 0 ? s : [" ", s])));
}

/** Whether a temple was built in its first year, and did not only change its faith. */
const isRaised = (plan: Plan, temple: Work): boolean =>
  !plan.works.some((w) => w.kind === "temple" && w.to === temple.from && w.size === temple.size);

/**
 * What a plan can be asked about, in all its years: its walls and gates, the roads and where they
 * lead, its quarters, its market, what is not a house, the corners that have their names from a
 * story, and where the families lived.
 */
export function placesOn(world: World, { plan, families, legends }: Details): PlanPlace[] {
  const { events, settlements, years } = world.society.history;
  const w = new Linker(world, years);
  const out: PlanPlace[] = [];
  type Bare = Omit<PlanPlace, "ref" | "note" | "events" | "line" | "isGround">;
  const add = (place: Bare & Partial<PlanPlace>): void => {
    const known = (place.events ?? []).filter((e) => e >= 0);
    out.push({ ref: null, note: [], line: null, isGround: false, ...place, events: known });
  };
  const since = (year: number): Piece[] =>
    year <= plan.founded ? ["since the founding"] : say`since ${yearSaid(year)}`;

  for (const [i, wall] of plan.walls.entries()) {
    const ring = [...wall.polygon, wall.polygon[0]!];
    const top = wall.polygon.reduce((a, b) => (b[1] < a[1] ? b : a));
    const ref = wall.landmark < 0 ? null : ({ kind: "landmark", id: wall.landmark } as const);
    for (const [n, { wall: kind, year, event }] of wall.phases.entries()) {
      const until = wall.phases[n + 1]?.year ?? wall.until;
      const label = ref === null ? WALLED[kind] : labelled(landmarkName(world, ref.id));
      add({
        label,
        ref,
        events: [event],
        at: top,
        near: 5,
        line: ring,
        from: year,
        until,
        rank: 1,
      });
    }
    for (const [n, { at, to, from }] of wall.gates.entries()) {
      const label = labelled(gateName(world, plan, i, n));
      const note =
        to < 0
          ? ["It opens on the fields."]
          : parts(say`The road to ${w.link("settlement", to, "the next town")} leaves here.`);
      const built = wall.phases.filter((p) => p.year <= from).at(-1) ?? wall.phases[0]!;
      const events = [built.event];
      add({ label, note, events, at, near: 9, from, until: wall.until, rank: 2 });
    }
  }

  for (const [i, q] of plan.quarters.entries()) {
    const label = labelled(quarterName(world, plan, i));
    const lasts = { from: q.year, until: plan.end };
    add({ label, events: [q.event], at: q.at, near: q.reach, isGround: true, ...lasts, rank: 1 });
  }
  for (const { polygon, market, marketYear } of plan.places) {
    if (market < 0) continue;
    const at = middleOf(polygon);
    const near = Math.max(...polygon.map(([x, y]) => span(x - at[0], y - at[1])));
    const lasts = { from: marketYear, until: plan.end };
    add({ label: "Market", events: [market], at, near, isGround: true, ...lasts, rank: 0 });
  }
  for (const { line: shore, piers, from, event } of plan.quays) {
    // A mere landing has a pier and no quay.
    const line = shore.length > 1 ? shore : piers[0];
    if (line === undefined) continue;
    const label = line === shore ? "Quay" : "Pier";
    const note = event >= 0 ? [] : parts(say`Ships have landed here ${since(from)}.`);
    const at = line[line.length >> 1]!;
    // A pier is a part of the quay that is built round it later.
    const quay = plan.quays.find(
      (q) => line !== shore && q.line.some((p) => span(p[0] - line[0]![0], p[1] - line[0]![1]) < 9),
    );
    const until = quay?.from ?? plan.end;
    add({ label, note, events: [event], at, near: 7, line, from, until, rank: 1 });
  }
  for (const work of plan.works) {
    if (isBurial(work)) burialPlaces(plan, work, w, since).forEach(add);
    else if (work.kind !== "dike") add(workPlace(world, plan, families, work, w, since));
    else {
      // Its stretches are one thing to ask about, named at the one in the middle.
      const all = plan.works.filter((x) => x.kind === "dike" && x.of === work.of);
      if (all[0] !== work) continue;
      const line = all.flatMap((x) => [along(x, -x.long / 2), along(x, x.long / 2)]);
      const until = Math.max(...all.map((x) => x.to));
      const { at } = all[all.length >> 1]!;
      add({ ...workPlace(world, plan, families, work, w, since), at, near: 6, line, until });
    }
  }

  const { mesh } = world.geography;
  const here = settlements[plan.settlement]!;
  for (const { to, from, until, line } of plan.roads) {
    // Its name stands where it leaves the sheet, with room for the words.
    const inside = line.filter(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) < 0.86 * plan.half);
    const at = inside.reduce((a, b) => (span(...b) > span(...a) ? b : a), plan.core);
    const there = settlements[to]!;
    const km = span(
      mesh.x[there.cell]! - mesh.x[here.cell]!,
      mesh.y[there.cell]! - mesh.y[here.cell]!,
    );
    const name = w.link("settlement", to, "the next town");
    const note = parts(say`It leads to ${name}, ${String(Math.round(km))} km away.`);
    // It is there because both places are, and because they trade.
    const known = events
      .of("settlement-founded", "route-opened")
      .filter(
        (e) =>
          e.year < until &&
          (e.type === "settlement-founded"
            ? e.settlements[0] === (there.founded > here.founded ? to : here.id)
            : e.settlements.includes(to) && e.settlements.includes(here.id)),
      );
    const reasons = known.slice(0, 2).map((e) => e.id);
    const label = labelled("Road to ", name);
    add({ label, note, events: reasons, at, near: 4, line, from, until, rank: 1 });
  }

  tellLegends(world, plan, families, legends).forEach(({ mark, tale }, i) => {
    const event = legends[i]!.event;
    const from = events.get(event)?.year;
    if (mark === null || from === undefined) return;
    const note = parts("They tell: ", tale);
    add({
      label: labelled(mark.name),
      note,
      events: [event],
      at: mark.at,
      near: 10,
      from,
      until: plan.end,
      rank: 2,
    });
  });
  for (const family of families) {
    const [x, y, ux, uy] = plan.lots.subarray(6 * family.lot, 6 * family.lot + 4) as unknown as [
      number,
      number,
      number,
      number,
    ];
    const at: Point = [x - 6 * uy, y + 6 * ux];
    // In each year only what they had done by then.
    const turns = [...new Set([family.from, ...family.deeds.map((d) => d.year), family.to])];
    turns.sort((a, b) => a - b);
    for (const [i, until] of turns.slice(1).entries()) {
      const note = familyLine(world, plan, family, until - 1);
      add({ label: `${family.name} family`, note, at, near: 7, from: turns[i]!, until, rank: 4 });
    }
  }
  return out;
}

/** What people call the workshop of a craft. */
const WORKSHOPS: Partial<Record<Good, string>> = {
  arms: "Forge",
  cloth: "Cloth hall",
  glass: "Glasshouse",
  silk: "Silk hall",
  sugar: "Sugar house",
  paper: "Paper mill",
  porcelain: "Kilns",
};

/** Where a town lays its dead to rest, what is done there, and what was before a faith with other ways. */
const BURIALS: Readonly<Record<BurialGround, readonly [label: string, told: string, was: string]>> =
  {
    graveyard: ["Graveyard", "The dead have been buried here", "The dead were buried here"],
    pyres: ["Burning ground", "The dead have been burned here", "The dead were burned here"],
    tower: [
      "Tower of the birds",
      "The dead have been left to the birds here",
      "The dead were left to the birds here",
    ],
    mounds: [
      "Burial mounds",
      "Mounds have been raised over the dead here",
      "Mounds were raised over the dead here",
    ],
  };

/** The point so many metres from the middle of a work, the way it faces. */
const along = ({ at, dir }: Work, by: number): Point => [at[0] + dir[0] * by, at[1] + dir[1] * by];

const isBurial = (work: Work): work is Work & { kind: BurialGround } =>
  Object.hasOwn(BURIALS, work.kind);

/** A burial ground while the town uses it, and once a faith with other ways has another. */
function burialPlaces(
  plan: Plan,
  work: Work & { kind: BurialGround },
  w: Linker,
  since: (year: number) => Piece[],
): Omit<PlanPlace, "line" | "isGround">[] {
  const { at, from, to: until, event, of } = work;
  const [label, told, was] = BURIALS[work.kind];
  const near = Math.max(8, (work.long + work.wide) / 4);
  const base = { ref: null, label, at, near, from, until, events: [event], rank: 2 as const };
  const faith = w.link("religion", of, "the old gods");
  const used = { ...base, note: parts(say`${told} ${since(from)}, as ${faith} would have it.`) };
  const next = plan.works.find((x) => isBurial(x) && x.from > from);
  if (next === undefined) return [used];
  const note = parts(
    say`${was} from ${yearSaid(from)} until ${yearSaid(next.from)}, when the town took to other ways.`,
  );
  return [
    { ...used, until: next.from },
    { ...base, from: next.from, note },
  ];
}

/** A building that is not a house, or the graves of an epidemic. */
function workPlace(
  world: World,
  plan: Plan,
  families: readonly Family[],
  work: Work,
  w: Linker,
  since: (year: number) => Piece[],
): Omit<PlanPlace, "line" | "isGround"> & { line?: Point[] } {
  const { kind, at, from, to: until, event, of, size } = work;
  const near = Math.max(8, (work.long + work.wide) / 4);
  const base = { ref: null, at, near, from, until, events: [event] };
  if (kind === "graves") {
    const sickness = w.link("epidemic", of, "a sickness");
    const note = parts(say`${sickness} filled them in ${yearSaid(from)}.`);
    return { ...base, label: "Graves", note: capitalised(note), rank: 2 };
  }
  if (kind === "workshop") {
    const good = GOODS[of];
    const note = parts(say`${capitalise(craftWords(good).who)} have worked here ${since(from)}.`);
    return { ...base, label: WORKSHOPS[good ?? "arms"] ?? "Workshop", note, rank: 1 };
  }
  if (kind === "watermill" || kind === "windmill") {
    const miller = families.find((f) => f.deeds.some((d) => d.kind === "mill" && d.year === from));
    const held = miller === undefined ? [] : say` The ${miller.name} family held it first.`;
    const note = parts(say`It has ground the corn here ${since(from)}.`, held);
    return { ...base, label: kind === "windmill" ? "Windmill" : "Watermill", note, rank: 2 };
  }
  if (kind !== "temple" || world.society.history.events.get(event)?.type === "landmark-begun") {
    const ref = { kind: "landmark", id: of } as const;
    const told = {
      ...base,
      ref,
      label: labelled(landmarkName(world, of)),
      note: [],
      rank: 0 as const,
    };
    return kind === "aqueduct" ? { ...told, near: 6, line: [at, along(work, size)] } : told;
  }
  const faith = w.link("religion", of, "the old gods");
  const note = isRaised(plan, work)
    ? say`It was built in ${yearSaid(from)} for ${faith}.`
    : say`It has served ${faith} ${since(from)}.`;
  return { ...base, label: TEMPLES[size] ?? "Temple", note: parts(note), rank: size > 0 ? 0 : 1 };
}

const HOMES: Partial<Record<Way, string>> = {
  herding: "Tents",
  hills: "Tower house",
  forest: "Long house",
};

/** What a field that bears something to sell is called, and what becomes of it. */
const SOLD: Readonly<Record<CropKind, readonly [label: string, note: string]>> = {
  vines: ["Vineyard", "Its grapes are pressed for wine."],
  olives: ["Olive grove", "Its olives are pressed for oil."],
  tea: ["Tea garden", "Its leaves are picked, dried and sold to towns far away."],
  cane: ["Cane field", "The towns near here boil its cane for sugar."],
  mulberries: ["Mulberry grove", "Its leaves feed the silkworms."],
  dyes: ["Dye field", "What grows here colours the cloth of the rich."],
  flax: ["Flax field", "The weavers near here spin and weave it."],
};

/** The field at a point in a year, if it is worked and bears something to sell. */
export function cropAt(plan: Plan, x: number, y: number, year: number): PlanPlace | null {
  const reach = farmedIn(plan, year);
  const i = plan.fields.findIndex(
    (f, k) => f.reach <= reach && plan.fieldUntil[k]! > year && inside(f.corners, x, y),
  );
  const crop = i < 0 ? undefined : plan.crops[plan.fieldCrop[i]! - 1];
  if (crop === undefined || crop.from > year || crop.until <= year) return null;
  const [label, note] = SOLD[crop.kind];
  return {
    label,
    note: [note],
    ref: null,
    events: [],
    at: [x, y],
    near: 0,
    line: null,
    from: crop.from,
    until: Math.min(crop.until, plan.fieldUntil[i]!),
    isGround: false,
    rank: 4,
  };
}

/** Whether a plot is a farm (with yard and barns) or, in a town, a mere house. */
export const isFarm = (plan: Plan, lot: number): boolean =>
  plan.manners[plan.lotManner[lot]!]!.farm > 0.35 && plan.lots[lot * 6 + 4]! > 11;

/** What the home on a plot is called: in the villages of those who do not farm it has a name of its own. */
function homeOf(plan: Plan, lot: number): string {
  const { way } = plan.manners[plan.lotManner[lot]!]!;
  return (isFarm(plan, lot) ? HOMES[way] : undefined) ?? "House";
}

/** The plot at a point in a year: who lives there, or what became of the house. Null on open ground. */
export function plotAt(plan: Plan, x: number, y: number, year: number): PlanPlace | null {
  const { lots } = plan;
  for (let i = 0; i < lots.length; i += 6) {
    const [dx, dy] = [x - lots[i]!, y - lots[i + 1]!];
    const [ux, uy] = [lots[i + 2]!, lots[i + 3]!];
    const back = dy * ux - dx * uy;
    if (Math.abs(dx * ux + dy * uy) > lots[i + 4]! / 2 || back < 0 || back > lots[i + 5]!) continue;
    let now = -1;
    let last = -1;
    plan.houseLot.forEach((lot, house) => {
      if (lot * 6 !== i || plan.houseFrom[house]! > year) return;
      if (plan.houseTo[house]! > year) now = house;
      else if (last < 0 || plan.houseTo[house]! > plan.houseTo[last]!) last = house;
    });
    if (now < 0 && last < 0) continue;
    const lost = last < 0 ? -1 : plan.houseEnd[last]!;
    const at: Point = [x, y];
    const base = { ref: null, at, near: 0, line: null, isGround: false, rank: 4 as const };
    const events = lost >= 0 ? [lost] : [];
    if (now >= 0) {
      const from = plan.houseFrom[now]!;
      const before = lost < 0 ? [] : [" What stood here before was lost."];
      const label = homeOf(plan, i / 6);
      const stood = label === "Tents" ? "They have stood" : "It has stood";
      const note = parts(say`${stood} here since ${yearSaid(from)}.`, before);
      return { ...base, label, note, events, from, until: plan.houseTo[now]! };
    }
    const from = plan.houseTo[last]!;
    const note = parts(say`A house stood here until ${yearSaid(from)}.`);
    const next = plan.houseFrom.reduce(
      (a, f, house) => (plan.houseLot[house]! * 6 === i && f > year ? Math.min(a, f) : a),
      plan.end,
    );
    return { ...base, label: "Empty plot", note, events, from, until: Math.max(next, year + 1) };
  }
  return null;
}
