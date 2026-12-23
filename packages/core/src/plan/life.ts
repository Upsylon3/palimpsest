import { dlog } from "../math/dmath";
import type { Prng } from "../rng/prng";
import { Queue, clamp, span } from "./geometry";
import type { Ground } from "./ground";
import type { Act, TownRecord } from "./record";
import type { Lot, Town } from "./town";

/** A house: the plot it stands on, the years it stood, and the event that ended it (-1 for none). */
export interface House {
  lot: number;
  from: number;
  /** The first year it no longer stands. */
  to: number;
  end: number;
}

/** The houses so many people live in: the larger the place, the more of them share one. */
export function housesFor(people: number): number {
  if (people < 1) return 0;
  const each = Math.max(4.6, 5.2 + (1.3 * dlog(people / 300)) / 2.302585092994046);
  return Math.max(1, Math.round(people / each));
}

/** Years a place takes to rebuild what it lost at once. */
const MENDING = 10;
/** The share of houses that may stand empty before some fall. */
const EMPTY = 0.035;

/**
 * Goes through the years of a settlement once. The cheapest free plots are built on as people come;
 * the dearest are left as they go; fires, floods, sacks and earthquakes take the houses in their
 * way, whose plots are among the first to be built on again.
 */
export function goThroughYears(
  town: Town,
  record: TownRecord,
  need: ArrayLike<number>,
  ground: Ground,
  rng: Prng,
): House[] {
  const { lots } = town;
  const houses: House[] = [];
  /** Per plot, the house that stands on it now, -1 for none. */
  const on = new Int32Array(lots.length).fill(-1);
  const free = new Queue();
  const leaving = new Queue();
  const opening = new Map<number, number[]>();
  const closing = new Map<number, number[]>();
  const note = (map: Map<number, number[]>, year: number, lot: number): void => {
    const list = map.get(year);
    if (list === undefined) map.set(year, [lot]);
    else list.push(lot);
  };
  lots.forEach((l, i) => {
    if (l.gone) return;
    if (l.open <= record.founded) free.push(l.cost, i);
    else note(opening, l.open, i);
    if (l.until < Infinity) note(closing, l.until, i);
  });
  let standing = 0;
  const build = (i: number, year: number): void => {
    on[i] = houses.length;
    houses.push({ lot: i, from: year, to: record.end, end: -1 });
    leaving.push(-lots[i]!.cost * rng.range(0.7, 1.3), houses.length - 1);
    standing++;
  };
  const end = (i: number, year: number, event: number): void => {
    const house = houses[on[i]!]!;
    house.to = year;
    house.end = event;
    on[i] = -1;
    standing--;
    if (lots[i]!.until > year) free.push(lots[i]!.cost, i);
  };
  /** The cheapest free plot of all, or of one quarter; -1 when there is none. */
  const next = (year: number): number => {
    for (let i = free.pop(); i >= 0; i = free.pop())
      if (on[i]! < 0 && lots[i]!.until > year) return i;
    return -1;
  };

  const strike = (act: Act & { kind: "damage" }): void => {
    const there: number[] = [];
    for (let i = 0; i < on.length; i++) if (on[i]! >= 0) there.push(i);
    const count = Math.min(there.length, Math.round(act.share * there.length));
    if (count === 0) return;
    const any = (): Lot => lots[there[rng.int(0, there.length - 1)]!]!;
    let harm: (l: Lot) => number;
    if (act.how === "flood") harm = (l) => -ground.water(l.mx, l.my) + rng.range(0, 25);
    else if (act.how === "earthquake") {
      const [, n2] = ground.noise;
      harm = (l) => n2(l.mx / 140 + 7, l.my / 140) + rng.range(0, 0.9);
    } else if (act.how === "fire") {
      // It starts in one house and runs before the wind.
      const from = any();
      const wx = rng.range(-1, 1);
      const wy = rng.range(-1, 1);
      const w = span(wx, wy) || 1;
      harm = (l) => {
        const dx = l.mx - from.mx;
        const dy = l.my - from.my;
        const along = (dx * wx + dy * wy) / w;
        const across = (-dx * wy + dy * wx) / w;
        return span(along > 0 ? along / 1.7 : along * 1.5, across) * rng.range(0.8, 1.3);
      };
    } else {
      // Sacks and sieges burn the place at several ends.
      const starts = [any(), any(), any(), any()].sort((a, b) => b.cost - a.cost).slice(0, 3);
      harm = (l) =>
        Math.min(...starts.map((o) => span(l.mx - o.mx, l.my - o.my))) * rng.range(0.7, 1.4);
    }
    const order = there
      .map((i) => ({ i, harm: harm(lots[i]!) }))
      .sort((a, b) => a.harm - b.harm || a.i - b.i);
    for (const { i } of order.slice(0, count)) end(i, act.year, act.event);
  };

  const damages = record.acts.filter((a) => a.kind === "damage");
  /** The quarters being built: how many houses each still gets whatever the need. */
  const quarters = town.hearts
    .map((h, i) => ({ h, i }))
    .filter(({ h }) => h.act !== null)
    .map(({ h, i }) => ({
      year: h.year,
      left: -1,
      lots: lots
        .map((l, k) => ({ l, k }))
        .filter(({ l }) => !l.gone && l.heart === i)
        .sort((a, b) => a.l.cost - b.l.cost)
        .map(({ k }) => k),
    }));
  let mending = -1;
  let d = 0;
  for (let year = record.founded; year < record.end; year++) {
    for (const i of opening.get(year) ?? []) if (on[i]! < 0) free.push(lots[i]!.cost, i);
    for (const i of closing.get(year) ?? []) if (on[i]! >= 0) end(i, year, lots[i]!.end);
    for (; d < damages.length && damages[d]!.year <= year; d++) {
      strike(damages[d]!);
      mending = year + MENDING;
    }
    for (const q of quarters) {
      if (year < q.year || year > q.year + 12) continue;
      if (q.left < 0) q.left = clamp(Math.round(standing * 0.07), 4, 90);
      for (let n = Math.ceil(q.left / (q.year + 13 - year)); n > 0 && q.left > 0; n--) {
        const i = q.lots.find((k) => on[k]! < 0 && lots[k]!.until > year);
        if (i === undefined) break;
        build(i, year);
        q.left--;
      }
    }
    const want = need[year - record.founded]!;
    let missing = want - standing;
    if (missing > 0 && year < mending) missing = Math.ceil(missing / (mending - year));
    for (; missing > 0; missing--) {
      const i = next(year);
      if (i < 0) break;
      build(i, year);
    }
    while (standing > want * (1 + EMPTY) + 1 && leaving.size > 0) {
      const i = leaving.pop();
      const { lot } = houses[i]!;
      if (on[lot] === i) end(lot, year, -1);
    }
  }
  return houses;
}
