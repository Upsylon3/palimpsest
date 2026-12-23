import { hashString128 } from "../hash";
import type { EventType } from "../history/types";

/** The part of a kind's wordings that a world favours: a third of them, and at least one. */
const FAVOURED = 3;

/** Of so many sentences, all but one keep to the favourites. */
const KEEPS = 4;

/**
 * The order in which a world tries the `n` wordings of a kind of event for one event; the first one
 * that suits it tells it.
 *
 * Every world has a voice of its own: its seed ranks the wordings of each kind, and it tells three
 * events in four by the third of them it ranks highest. The voice only chooses between plain
 * wordings, which all say the same.
 */
export function wordingOrder(seed: string, type: EventType, event: number, n: number): number[] {
  const ranked = Array.from({ length: n }, (_, i) => i)
    .map((i) => ({ i, rank: hashString128(`voice:${seed}:${type}:${i}`)[0] }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map((x) => x.i);
  const [keeps, pick] = hashString128(String(event));
  const among = keeps % KEEPS === 0 ? n : Math.max(1, Math.round(n / FAVOURED));
  const first = ranked[pick % among]!;
  return [first, ...ranked.filter((i) => i !== first)];
}
