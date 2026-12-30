import { WorkedOut, oneByOne } from "../list/worked-out";
import type { History, Treasure, TreasureStay } from "./types";

/** Who had a treasure for a while: the lord of the place it lay in, or a house of worship there. */
export interface TreasureOwner {
  /** -1 where nobody ruled the place. */
  realm: number;
  /** The faith whose house of worship kept it, -1 for a court. */
  religion: number;
  settlement: number;
  from: number;
  /** -1 while it is theirs. */
  until: number;
  /** The stay it belongs to, and whether it only passed to them with the place. */
  stay: TreasureStay;
  withPlace: boolean;
}

interface Lord {
  realm: number;
  from: number;
}

/** By province, who held it from when on, read once from the log. */
export const lords = new WorkedOut(function* (h: History): Generator<void, Map<number, Lord[]>> {
  const all = new Map<number, Lord[]>();
  yield* oneByOne(h.events, (e) => {
    for (const f of e.effects) {
      if (f.kind !== "owner") continue;
      const list = all.get(f.province);
      const next = { realm: f.realm, from: e.year };
      if (list === undefined) all.set(f.province, [next]);
      else if (list.at(-1)!.from === e.year) list[list.length - 1] = next;
      else if (list.at(-1)!.realm !== f.realm) list.push(next);
    }
  });
  return all;
});

/** Who held a province from when on. */
export const lordsOf = (h: History, province: number): readonly Lord[] =>
  lords.of(h).get(province) ?? [];

/** Everybody who had a treasure, in order: a town that changes hands takes its treasures along. */
export function ownersOf(h: History, t: Treasure): TreasureOwner[] {
  const out: TreasureOwner[] = [];
  for (const stay of t.stays) {
    const { settlement, religion } = stay;
    const end = stay.until < 0 ? h.years + 1 : stay.until;
    const add = (realm: number, from: number, until: number, withPlace: boolean): void => {
      const last = out.at(-1);
      // The same lord who moved it from one town to another had it all the while.
      if (last !== undefined && last.until === from && last.religion === religion) {
        if (religion >= 0 ? last.settlement === settlement : last.realm === realm) {
          last.until = until;
          return;
        }
      }
      out.push({ realm, religion, settlement, from, until, stay, withPlace });
    };
    if (religion >= 0) {
      add(-1, stay.from, stay.until, false);
      continue;
    }
    const held = lordsOf(h, h.settlements[settlement]!.province);
    let first = true;
    // Nobody ruled the place yet.
    const none = Math.min(end, held[0]?.from ?? h.years + 1);
    if (none > stay.from) {
      add(-1, stay.from, none > h.years ? -1 : none, false);
      first = false;
    }
    held.forEach((lord, i) => {
      const from = Math.max(stay.from, lord.from);
      const until = Math.min(end, held[i + 1]?.from ?? h.years + 1);
      if (from > until || (from === until && !(from === stay.from && until === end))) return;
      add(lord.realm, from, until > h.years ? -1 : until, !first);
      first = false;
    });
  }
  return out;
}
