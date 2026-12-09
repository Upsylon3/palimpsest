import { foldName } from "../../src/language/names";
import type { World } from "../../src/world/types";

/** The naming figures of one people's settlement names. */
export interface PeopleNameStats {
  people: number;
  settlements: number;
  /** Share of the people's settlement names held by its most common head concept. */
  topHeadShare: number;
  topHead: string;
  /** Share starting with the same first 3 letters, the most common prefix. */
  topPrefixShare: number;
  topPrefix: string;
}

/** The naming figures of a world's settlement names. */
export interface WorldNameStats {
  names: number;
  /** Settlement names whose modifier is "new". */
  newCount: number;
  peoples: PeopleNameStats[];
}

function top(counts: Map<string, number>): [string, number] {
  let best = "";
  let n = 0;
  for (const [key, count] of counts) {
    if (count > n || (count === n && key < best)) {
      best = key;
      n = count;
    }
  }
  return [best, n];
}

/** Head concepts, "new" modifiers and shared first syllables of every settlement name, per people. */
export function nameStats(world: World): WorldNameStats {
  const per = new Map<
    number,
    { heads: Map<string, number>; prefixes: Map<string, number>; n: number }
  >();
  let newCount = 0;
  const settlements = world.society.history.settlements;
  for (const s of settlements) {
    const record = world.society.names[s.nameId]!;
    const concepts = record.concepts;
    if (concepts.length >= 2 && concepts[0] === "new") newCount++;
    let entry = per.get(s.people);
    if (entry === undefined)
      per.set(s.people, (entry = { heads: new Map(), prefixes: new Map(), n: 0 }));
    entry.n++;
    const head = concepts[concepts.length - 1] ?? "";
    entry.heads.set(head, (entry.heads.get(head) ?? 0) + 1);
    const prefix = foldName(record.text).slice(0, 3);
    entry.prefixes.set(prefix, (entry.prefixes.get(prefix) ?? 0) + 1);
  }
  const peoples: PeopleNameStats[] = [...per.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([people, e]) => {
      const [topHead, h] = top(e.heads);
      const [topPrefix, p] = top(e.prefixes);
      return {
        people,
        settlements: e.n,
        topHeadShare: h / e.n,
        topHead,
        topPrefixShare: p / e.n,
        topPrefix,
      };
    });
  return { names: settlements.length, newCount, peoples };
}
