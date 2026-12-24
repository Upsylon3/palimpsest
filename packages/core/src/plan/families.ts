import { coinName, createNameBook } from "../language/names";
import type { StreamFactory } from "../rng/streams";
import type { World } from "../world/types";
import type { Plan } from "./plan";

/** What a family is known for: how it came, what it held or built, and how it ended. */
export type DeedKind =
  "founded" | "came" | "mill" | "temple" | "gate" | "burned" | "died-out" | "left";

export interface Deed {
  kind: DeedKind;
  year: number;
  /** The event it belongs to; -1. */
  event: number;
}

export interface Family {
  name: string;
  gloss: string;
  people: number;
  /** The plot its house stands on. */
  lot: number;
  /** The years it lived there: the first, and the first it no longer did. */
  from: number;
  to: number;
  deeds: Deed[];
}

/** What families are named after, by how they are first known: their work, or where they come from. */
const NAMED: Partial<Record<DeedKind, readonly string[][]>> = {
  founded: [
    ["hearth"],
    ["spring"],
    ["field"],
    ["old", "home"],
    ["hill"],
    ["stead"],
    ["thorn"],
    ["elm"],
  ],
  came: [["far", "home"], ["crossing"], ["lost", "field"], ["new", "hearth"], ["raven"], ["heron"]],
  mill: [["mill"], ["white", "mill"], ["stream"], ["swift", "brook"]],
  temple: [["shrine"], ["light"], ["bright", "stone"], ["temple"]],
  gate: [["gate"], ["tower"], ["iron", "gate"], ["high", "stone"]],
};
const MORE = [
  ["fox"],
  ["crow"],
  ["birch"],
  ["willow"],
  ["grey", "wolf"],
  ["black", "stag"],
  ["hawk"],
  ["yew"],
];

/** Years a plot may lie empty before the family is said to have left. */
const AWAY = 12;

/**
 * The families a place remembers: a founder or two, one that came with each quarter of newcomers,
 * those who held the mill or the gate and built the temple. Each lives on a plot of the plan and
 * shares its fate.
 */
export function familiesOf(world: World, plan: Plan, streams: StreamFactory): Family[] {
  const { history, peoples, languages } = world.society;
  const rng = streams("families");
  const book = createNameBook();
  const houses = plan.houseLot.length;
  /** Per plot, its houses in the order of their years. */
  const onLot = new Map<number, number[]>();
  for (let i = 0; i < houses; i++) {
    const list = onLot.get(plan.houseLot[i]!);
    if (list === undefined) onLot.set(plan.houseLot[i]!, [i]);
    else list.push(i);
  }
  for (const list of onLot.values()) list.sort((a, b) => plan.houseFrom[a]! - plan.houseFrom[b]!);
  const taken = new Set<number>();
  const out: Family[] = [];

  const settle = (kind: DeedKind, year: number, event: number, manner: number): void => {
    // A house of that year or soon after, in the quarter the family belongs to.
    let lot = -1;
    let house = -1;
    let best = Infinity;
    for (let i = 0; i < houses; i++) {
      const at = plan.houseLot[i]!;
      if (taken.has(at) || (manner >= 0 && plan.lotManner[at] !== manner)) continue;
      if (plan.houseFrom[i]! < year || plan.houseFrom[i]! > year + 40) continue;
      const score = plan.houseFrom[i]! - year + (plan.lotPick[at]! % 97) / 9;
      if (score < best) {
        best = score;
        lot = at;
        house = i;
      }
    }
    if (lot < 0) return;
    taken.add(lot);
    const people = plan.manners[plan.lotManner[lot]!]!.people;
    const language = languages[peoples[people]!.languageId]!;
    const named = coinName(
      book,
      language,
      "dynasty",
      [rng.pick(NAMED[kind] ?? MORE), rng.pick(MORE), rng.pick(MORE)],
      year,
      people,
      rng,
    );
    const all = onLot.get(lot)!;
    const mine = all.slice(all.indexOf(house));
    const deeds: Deed[] = [{ kind, year, event }];
    const from = year;
    let to = plan.houseTo[mine[0]!]!;
    for (const [n, i] of mine.entries()) {
      if (n > 0 && plan.houseFrom[i]! > to + AWAY) break;
      to = plan.houseTo[i]!;
      if (plan.houseEnd[i]! >= 0)
        deeds.push({ kind: "burned", year: to, event: plan.houseEnd[i]! });
    }
    // An epidemic may be the end of a family.
    for (const w of plan.works) {
      if (w.kind !== "graves" || w.from <= from + 20 || w.from >= to || !rng.chance(0.16)) continue;
      to = w.from;
      deeds.push({ kind: "died-out", year: to, event: -1 });
      break;
    }
    const last = deeds.at(-1)!;
    if (to < plan.end && last.kind !== "died-out") {
      if (last.kind === "burned" && last.year === to) deeds.pop();
      deeds.push({ kind: "left", year: to, event: last.kind === "burned" ? last.event : -1 });
    }
    out.push({
      name: named.text,
      gloss: named.gloss,
      people,
      lot,
      from,
      to,
      deeds: deeds.filter((d) => d.year <= to),
    });
  };

  const most = plan.people.reduce((a, b) => Math.max(a, b), 0);
  const founding = history.events.find(
    (e) => e.type === "settlement-founded" && e.settlements[0] === plan.settlement,
  );
  for (let i = 0; i < (most > 2500 ? 2 : 1); i++)
    settle("founded", plan.founded, founding?.id ?? -1, 0);
  for (const q of plan.quarters.filter((x) => x.kind === "newcomers").slice(0, 4))
    settle("came", q.year, q.event, q.manner);
  const mill = plan.works.find((w) => w.kind === "watermill" || w.kind === "windmill");
  if (mill !== undefined) settle("mill", mill.from, -1, -1);
  const temple = plan.works.filter((w) => w.kind === "temple").at(-1);
  if (temple !== undefined && temple.size > 0) settle("temple", temple.from, temple.event, -1);
  const wall = plan.walls.at(-1);
  if (wall !== undefined) settle("gate", wall.phases[0]!.year, wall.phases[0]!.event, -1);
  return out.sort((a, b) => a.from - b.from);
}
