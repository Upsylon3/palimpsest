import { GOODS } from "../history/goods";
import { span, type Point } from "../plan/geometry";
import { TRADE_OF } from "../plan/legends";
import type { Plan } from "../plan/plan";
import { widthAt } from "../plan/rivers";
import type { World } from "../world/types";
import type { SentencePart } from "./entity";
import { Linker, parts, say } from "./parts";

/** The craftsmen of each good, in the order of `GOODS`. */
export const CRAFTSMEN: readonly string[] = GOODS.map((good) => `${TRADE_OF[good]}s`);

/** A quarter by why it is there: "the Weavers' quarter", "the quarter of those from Ashford". */
export function quarterName(world: World, plan: Plan, i: number): SentencePart[] {
  const q = plan.quarters[i];
  const w = new Linker(world, world.society.history.years);
  if (q === undefined) return ["the old quarter"];
  switch (q.kind) {
    case "court":
      return ["the Court quarter"];
    case "harbour":
      return ["the Harbour quarter"];
    case "crossing":
      return ["the quarter across the river"];
    case "craft":
      return [
        `the ${(CRAFTSMEN[q.of] ?? "craftsmen").replace(/^./, (c) => c.toUpperCase())}' quarter`,
      ];
    case "newcomers":
      return q.of >= 0
        ? parts(...say`the ${w.link("settlement", q.of, "far")} quarter`)
        : parts(...say`the quarter of ${w.link("people", q.people, "the newcomers")}`);
  }
}

const SIDES = ["East", "South", "West", "North"] as const;
/** What tells apart the gates on one side of a wall that lead to no neighbour. */
const ON_ONE_SIDE = ["", "Little ", "Far ", "Low "] as const;

/** How near a bank a gate stands to be one of the bridge's, m. */
const BANK = 45;

/**
 * A gate by the neighbour its road leads to, or by the side it is on. Where a road goes through the
 * walls again, over a river or round a bend, only the outermost gate has the neighbour's name. The
 * gates of a ring that still stood within a wider one are the old ones.
 */
export function gateName(world: World, plan: Plan, wall: number, gate: number): SentencePart[] {
  const g = plan.walls[wall]?.gates[gate];
  if (g === undefined) return ["the gate"];
  const { until } = plan.walls[wall]!;
  const the = plan.walls.slice(wall + 1).some((o) => o.phases[0]!.year < until) ? "the Old" : "the";
  const w = new Linker(world, world.society.history.years);
  if (g.to >= 0) {
    const { core, ground } = plan;
    const far = ({ at }: { at: Point }): number => span(at[0] - core[0], at[1] - core[1]);
    const same = plan.walls[wall]!.gates.filter((o) => o.to === g.to).sort(
      (a, b) => far(b) - far(a),
    );
    const i = same.indexOf(g);
    const isLast = i === same.length - 1;
    const [x, y] = g.at;
    const byRiver = ground.rivers.some((river) =>
      river.line.some((p, k) => span(p[0] - x, p[1] - y) < widthAt(river, k) / 2 + BANK),
    );
    if (i > 0 && byRiver) return [`${the} ${isLast ? "Bridge" : "River"} Gate`];
    const name = w.link("settlement", g.to, "Old");
    if (i > 0) return parts(...say`${the} ${isLast ? "Inner" : "Middle"} ${name} Gate`);
    return parts(...say`${the} ${name} Gate`);
  }
  const sideOf = ({ dir: [x, y] }: { dir: Point }): number =>
    Math.abs(x) > Math.abs(y) ? (x > 0 ? 0 : 2) : y > 0 ? 1 : 3;
  const side = sideOf(g);
  const there = plan.walls[wall]!.gates.filter((o) => o.to < 0 && sideOf(o) === side);
  return [`${the} ${ON_ONE_SIDE[there.indexOf(g) % ON_ONE_SIDE.length]}${SIDES[side]} Gate`];
}
