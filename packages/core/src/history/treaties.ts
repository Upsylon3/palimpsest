import type { SimContext, SimState } from "./simulate";
import type { Cause, Effect, Treaty, TreatyKind } from "./types";

/**
 * Treaty bookkeeping shared by the realms, war, marriage and diplomacy systems: recording and
 * ending treaties, and reading alliances and overlords. It imports nothing from the systems, so
 * any of them can use it.
 */

/** Two ids in either order as one number. */
export const pairKey = (a: number, b: number): number =>
  a < b ? a * 1_000_000 + b : b * 1_000_000 + a;

/** The kinds that stay in force until ended; the others are made at once. */
const LASTING: ReadonlySet<TreatyKind> = new Set(["alliance", "vassalage", "tribute"]);

/** The ids of the treaties in force: all of them, and those of each party. */
interface Book {
  all: Set<number>;
  of: Map<number, Set<number>>;
}

/** One book per run (keyed by the run's state). */
const books = new WeakMap<SimState, Book>();

function enter({ all, of }: Book, t: Treaty): void {
  all.add(t.id);
  for (const realm of t.parties) {
    const own = of.get(realm);
    if (own === undefined) of.set(realm, new Set([t.id]));
    else own.add(t.id);
  }
}

/** The treaties in force, from the records and `treatyActive` the first time it is asked for. */
function inForce(ctx: SimContext): Book {
  let book = books.get(ctx.state);
  if (book === undefined) {
    book = { all: new Set(), of: new Map() };
    for (const t of ctx.society.history.treaties) {
      if (ctx.state.treatyActive[t.id] === 1) enter(book, t);
    }
    books.set(ctx.state, book);
  }
  return book;
}

/**
 * Records a treaty made in `year` and returns it. An alliance, a vassalage or a tribute is in
 * force from now (the caller's event carries `startEffect`); a peace, a marriage or a sale is
 * made at once and ends in its year.
 */
export function recordTreaty(
  ctx: SimContext,
  kind: TreatyKind,
  year: number,
  parties: [number, number],
  fields: { war?: number; provinces?: number[]; tribute?: number } = {},
): Treaty {
  const treaties = ctx.society.history.treaties;
  const lasting = LASTING.has(kind);
  const t: Treaty = {
    id: treaties.length,
    kind,
    year,
    ended: lasting ? -1 : year,
    parties,
    war: fields.war ?? -1,
    provinces: fields.provinces ?? [],
    tribute: fields.tribute ?? 0,
  };
  treaties.push(t);
  ctx.state.treatyActive.push(lasting ? 1 : 0);
  if (lasting) enter(inForce(ctx), t);
  return t;
}

/** The effect that puts treaty `t` in force, for the event that makes it. */
export const startEffect = (t: Treaty): Effect => ({
  kind: "treaty-active",
  treaty: t.id,
  active: true,
});

/** Ends treaty `id` in `year` and returns the effect for the event that ends it. */
export function closeTreaty(ctx: SimContext, id: number, year: number): Effect {
  const t = ctx.society.history.treaties[id]!;
  t.ended = year;
  ctx.state.treatyActive[id] = 0;
  const { all, of } = inForce(ctx);
  all.delete(id);
  for (const realm of t.parties) of.get(realm)?.delete(id);
  return { kind: "treaty-active", treaty: id, active: false };
}

/** The treaties in force, by id, optionally of one kind and with `realm` as a party. */
export function treatiesInForce(ctx: SimContext, kind?: TreatyKind, realm = -1): Treaty[] {
  const treaties = ctx.society.history.treaties;
  const out: Treaty[] = [];
  const { all, of } = inForce(ctx);
  for (const id of realm >= 0 ? (of.get(realm) ?? []) : all) {
    const t = treaties[id]!;
    if (kind === undefined || t.kind === kind) out.push(t);
  }
  return out.sort((a, b) => a.id - b.id);
}

/** `realm`'s allies now, ascending. */
export function alliesOf(ctx: SimContext, realm: number): number[] {
  return treatiesInForce(ctx, "alliance", realm)
    .map((t) => (t.parties[0] === realm ? t.parties[1] : t.parties[0]))
    .sort((a, b) => a - b);
}

/** `realm`'s vassals now, ascending. */
export function vassalsOf(state: Pick<SimState, "realmOverlord">, realm: number): number[] {
  const out: number[] = [];
  for (let r = 0; r < state.realmOverlord.length; r++) {
    if (state.realmOverlord[r] === realm) out.push(r);
  }
  return out;
}

/** Whether `a` stands above `b` in a chain of overlords (`b`'s overlord, or that one's, ...). */
export function isAbove(state: Pick<SimState, "realmOverlord">, a: number, b: number): boolean {
  const seen = new Set<number>();
  for (
    let o = state.realmOverlord[b] ?? -1;
    o >= 0 && !seen.has(o);
    o = state.realmOverlord[o] ?? -1
  ) {
    if (o === a) return true;
    seen.add(o);
  }
  return false;
}

/**
 * Makes `vassal` the vassal of `overlord` in `year`: the treaty and the effects for the event
 * that records it (`vassal-sworn`, or the peace that imposed it).
 */
export function swear(
  ctx: SimContext,
  vassal: number,
  overlord: number,
  year: number,
  war = -1,
): { treaty: Treaty; effects: Effect[] } {
  const treaty = recordTreaty(ctx, "vassalage", year, [vassal, overlord], { war });
  ctx.state.realmOverlord[vassal] = overlord;
  return {
    treaty,
    effects: [startEffect(treaty), { kind: "overlord", realm: vassal, overlord }],
  };
}

/** Logs the `vassal-sworn` event of a vassalage just made by `swear`. */
export function logSworn(
  ctx: SimContext,
  sworn: { treaty: Treaty; effects: Effect[] },
  year: number,
  causes: Cause[],
): number {
  const [vassal, overlord] = sworn.treaty.parties;
  const h = ctx.society.history;
  const seat = h.settlements[ctx.state.realmCapital[vassal]!];
  return ctx.log.add({
    year,
    type: "vassal-sworn",
    province: seat?.province ?? -1,
    cell: seat?.cell ?? -1,
    realms: [vassal, overlord],
    peoples: [],
    settlements: [],
    wars: [],
    provinces: [],
    causes,
    effects: sworn.effects,
    notable: true,
    subjects: [{ kind: "treaty", id: sworn.treaty.id }],
  });
}

/**
 * Frees `vassal` from its overlord in `year`: a `vassal-freed` event with `causes`, ending the
 * vassalage. The overlord may have fallen earlier in the year (its fall is then the cause).
 */
export function freeVassal(ctx: SimContext, vassal: number, year: number, causes: Cause[]): number {
  const overlord = ctx.state.realmOverlord[vassal]!;
  const treaty = treatiesInForce(ctx, "vassalage", vassal).find((t) => t.parties[0] === vassal);
  const effects: Effect[] = [{ kind: "overlord", realm: vassal, overlord: -1 }];
  if (treaty !== undefined) effects.unshift(closeTreaty(ctx, treaty.id, year));
  ctx.state.realmOverlord[vassal] = -1;
  const h = ctx.society.history;
  const seat = h.settlements[ctx.state.realmCapital[vassal]!];
  return ctx.log.add({
    year,
    type: "vassal-freed",
    province: seat?.province ?? -1,
    cell: seat?.cell ?? -1,
    realms: [vassal, overlord],
    peoples: [],
    settlements: [],
    wars: [],
    provinces: [],
    causes,
    effects,
    notable: true,
    subjects: treaty === undefined ? [] : [{ kind: "treaty", id: treaty.id }],
  });
}

/**
 * What `realm`'s fall in `year` ends: the effects for its `realm-fell` event (its own overlord
 * cleared, and every treaty in force it is a party to ended, except the vassalages of its own
 * vassals), and those vassals, whom the caller frees after the event (`freeVassal`).
 */
export function fallTreaties(
  ctx: SimContext,
  realm: number,
  year: number,
): { effects: Effect[]; vassals: number[] } {
  const effects: Effect[] = [];
  for (const t of treatiesInForce(ctx, undefined, realm)) {
    if (t.kind === "vassalage" && t.parties[1] === realm) continue;
    effects.push(closeTreaty(ctx, t.id, year));
  }
  if ((ctx.state.realmOverlord[realm] ?? -1) >= 0) {
    ctx.state.realmOverlord[realm] = -1;
    effects.push({ kind: "overlord", realm, overlord: -1 });
  }
  return { effects, vassals: vassalsOf(ctx.state, realm) };
}
