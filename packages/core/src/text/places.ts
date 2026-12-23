import type { Plan } from "../plan/plan";
import type { World } from "../world/types";
import { landmarkName, type SentencePart } from "./entity";
import { Linker, parts, say } from "./parts";

/** The craftsmen of each good, in the order of `GOODS`. */
export const CRAFTSMEN = [
  "millers",
  "tanners",
  "fishers",
  "salters",
  "smiths",
  "carpenters",
  "masons",
];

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

/** A gate by the neighbour its road leads to, or by the side it is on. */
export function gateName(world: World, plan: Plan, wall: number, gate: number): SentencePart[] {
  const g = plan.walls[wall]?.gates[gate];
  if (g === undefined) return ["the gate"];
  const w = new Linker(world, world.society.history.years);
  if (g.to >= 0) return parts(...say`the ${w.link("settlement", g.to, "Old")} Gate`);
  const [x, y] = g.dir;
  const side = Math.abs(x) > Math.abs(y) ? (x > 0 ? 0 : 2) : y > 0 ? 1 : 3;
  return [`the ${SIDES[side]} Gate`];
}

export { landmarkName };
