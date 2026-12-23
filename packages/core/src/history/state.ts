import {
  SUCCESSION_LAWS,
  type Effect,
  type History,
  type HistoryEvent,
  type Snapshot,
} from "./types";

/** The state of the world in one year: a snapshot's fields with fresh arrays. */
export interface YearState {
  year: number;
  provincePopulation: Float32Array;
  provincePeople: Int32Array;
  provinceOwner: Int32Array;
  settlementPopulation: Float32Array;
  settlementAlive: Uint8Array;
  settlementRole: Uint8Array;
  realmAlive: Uint8Array;
  realmCapital: Int32Array;
  realmGovernment: Uint8Array;
  warActive: Uint8Array;
  peopleAlive: Uint8Array;
  realmRuler: Int32Array;
  realmRegent: Int32Array;
  realmLaw: Uint8Array;
  realmWealth: Float32Array;
  routeActive: Uint8Array;
  realmOverlord: Int32Array;
  treatyActive: Uint8Array;
  provinceReligion: Int32Array;
  realmReligion: Int32Array;
  epidemicActive: Uint8Array;
  peopleCulture: Float32Array;
  settlementName: Int32Array;
  realmInnovations: Uint32Array;
  landmarkState: Uint8Array;
}

/** Applies effects, in order, to the discrete fields of `state`. Populations are not touched. */
export function applyEffects(state: YearState, effects: readonly Effect[]): void {
  for (const e of effects) {
    switch (e.kind) {
      case "owner":
        state.provinceOwner[e.province] = e.realm;
        break;
      case "people":
        state.provincePeople[e.province] = e.people;
        break;
      case "settlement-alive":
        state.settlementAlive[e.settlement] = e.alive ? 1 : 0;
        break;
      case "settlement-role":
        state.settlementRole[e.settlement] = e.role;
        break;
      case "realm-alive":
        state.realmAlive[e.realm] = e.alive ? 1 : 0;
        break;
      case "capital":
        state.realmCapital[e.realm] = e.settlement;
        break;
      case "government":
        state.realmGovernment[e.realm] = e.form;
        break;
      case "war-active":
        state.warActive[e.war] = e.active ? 1 : 0;
        break;
      case "people-alive":
        state.peopleAlive[e.people] = e.alive ? 1 : 0;
        break;
      case "ruler":
        state.realmRuler[e.realm] = e.character;
        break;
      case "regent":
        state.realmRegent[e.realm] = e.character;
        break;
      case "law":
        state.realmLaw[e.realm] = SUCCESSION_LAWS.indexOf(e.law);
        break;
      case "route-active":
        state.routeActive[e.route] = e.active ? 1 : 0;
        break;
      case "overlord":
        state.realmOverlord[e.realm] = e.overlord;
        break;
      case "treaty-active":
        state.treatyActive[e.treaty] = e.active ? 1 : 0;
        break;
      case "province-religion":
        state.provinceReligion[e.province] = e.religion;
        break;
      case "realm-religion":
        state.realmReligion[e.realm] = e.religion;
        break;
      case "epidemic-active":
        state.epidemicActive[e.epidemic] = e.active ? 1 : 0;
        break;
      case "culture":
        // Interpolated between snapshots, like populations (see the effect).
        break;
      case "settlement-name":
        state.settlementName[e.settlement] = e.name;
        break;
      case "innovation":
        state.realmInnovations[e.realm] = state.realmInnovations[e.realm]! | (1 << e.innovation);
        break;
      case "landmark":
        state.landmarkState[e.landmark] = e.state;
        break;
      case "damage":
        // The people it cost: `interpolate` draws them.
        break;
      case "siege":
      case "quarter":
      case "market":
      case "walls":
        // For its sentence and its settlement's plan. It changes nothing by itself.
        break;
    }
  }
}

function copyOf(s: Snapshot, year: number): YearState {
  return {
    year,
    provincePopulation: s.provincePopulation.slice(),
    provincePeople: s.provincePeople.slice(),
    provinceOwner: s.provinceOwner.slice(),
    settlementPopulation: s.settlementPopulation.slice(),
    settlementAlive: s.settlementAlive.slice(),
    settlementRole: s.settlementRole.slice(),
    realmAlive: s.realmAlive.slice(),
    realmCapital: s.realmCapital.slice(),
    realmGovernment: s.realmGovernment.slice(),
    warActive: s.warActive.slice(),
    peopleAlive: s.peopleAlive.slice(),
    realmRuler: s.realmRuler.slice(),
    realmRegent: s.realmRegent.slice(),
    realmLaw: s.realmLaw.slice(),
    realmWealth: s.realmWealth.slice(),
    routeActive: s.routeActive.slice(),
    realmOverlord: s.realmOverlord.slice(),
    treatyActive: s.treatyActive.slice(),
    provinceReligion: s.provinceReligion.slice(),
    realmReligion: s.realmReligion.slice(),
    epidemicActive: s.epidemicActive.slice(),
    peopleCulture: s.peopleCulture.slice(),
    settlementName: s.settlementName.slice(),
    realmInnovations: s.realmInnovations.slice(),
    landmarkState: s.landmarkState.slice(),
  };
}

/** `out[i] = a[i] + (b[i] - a[i]) * t`, in place over a copy of `a`. */
function lerpInto(out: Float32Array, a: Float32Array, b: Float32Array, t: number): void {
  for (let i = 0; i < out.length; i++) out[i] = a[i]! + (b[i]! - a[i]!) * t;
}

/** An event that cost a settlement people: how many lived there just before and just after it. */
interface Loss {
  year: number;
  settlement: number;
  before: number;
  after: number;
}

/** The losses of the events from index `from` up to and including year `to`, in their order. */
function lossesUntil(events: readonly HistoryEvent[], from: number, to: number): Loss[] {
  const out: Loss[] = [];
  for (let i = from; i < events.length && events[i]!.year <= to; i++) {
    const { year, effects } = events[i]!;
    for (const e of effects) {
      if (e.kind === "damage")
        out.push({ year, settlement: e.settlement, before: e.before, after: e.after });
    }
  }
  return out;
}

/**
 * The settlements that lost people between two snapshots: their line runs from the first snapshot
 * to the people just before the loss, and from those just after it to the next loss or snapshot, so
 * that a sacked town does not begin to shrink years before its sack.
 */
function drawLosses(
  state: YearState,
  base: Snapshot,
  next: Snapshot,
  losses: readonly Loss[],
): void {
  const { year, settlementPopulation: people } = state;
  const last = new Map<number, { year: number; people: number }>();
  const drawn = new Set<number>();
  const line = (s: number, year1: number, people1: number): void => {
    const from = last.get(s) ?? { year: base.year, people: base.settlementPopulation[s]! };
    const t = (year - from.year) / (year1 - from.year);
    people[s] = from.people + (people1 - from.people) * t;
    drawn.add(s);
  };
  for (const l of losses) {
    if (l.year <= year) last.set(l.settlement, { year: l.year, people: l.after });
    else if (!drawn.has(l.settlement)) line(l.settlement, l.year, l.before);
  }
  for (const s of last.keys()) {
    if (!drawn.has(s)) line(s, next.year, next.settlementPopulation[s]!);
  }
}

/**
 * Sets what runs straight from one snapshot to the next as it is in the year of `state`; `losses`
 * are those between the two, the year of the next one included.
 */
function interpolate(
  state: YearState,
  base: Snapshot,
  next: Snapshot,
  losses: readonly Loss[],
): void {
  const t = (state.year - base.year) / (next.year - base.year);
  lerpInto(state.provincePopulation, base.provincePopulation, next.provincePopulation, t);
  lerpInto(state.settlementPopulation, base.settlementPopulation, next.settlementPopulation, t);
  if (losses.length > 0) drawLosses(state, base, next, losses);
  lerpInto(state.realmWealth, base.realmWealth, next.realmWealth, t);
  lerpInto(state.peopleCulture, base.peopleCulture, next.peopleCulture, t);
}

/** Index of the last snapshot whose year is at most `year` (snapshots ascend by year). */
function snapshotAtOrBefore(snapshots: readonly Snapshot[], year: number): number {
  let lo = 0;
  let hi = snapshots.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (snapshots[mid]!.year <= year) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * The world as it stood at the end of `year`, for 0 <= year <= `history.years`. The discrete
 * fields (owners, peoples, who is alive, roles, capitals, governments, wars, rulers, regents,
 * laws, open routes, overlords, treaties in force, religions, epidemics, settlement names, innovations) come from the last
 * snapshot at or before `year` plus the effects of the events after that snapshot, up to and
 * including `year`, applied in id order. Populations and wealth are interpolated linearly between the two
 * snapshots around `year`, and so are the peoples' cultures: a display approximation, since they are only recorded at snapshots.
 * What a settlement loses in an event (a `damage` effect) falls in the event's own year.
 * Throws a RangeError outside [0, years].
 */
export function stateAt(history: History, year: number): YearState {
  if (!(year >= 0 && year <= history.years)) {
    throw new RangeError(`stateAt: year ${year} is outside [0, ${history.years}]`);
  }
  const si = snapshotAtOrBefore(history.snapshots, year);
  const base = history.snapshots[si]!;
  const state = copyOf(base, year);

  const next = history.snapshots[si + 1];

  // Events are ordered by year: find the first one after the snapshot, then replay up to `year`.
  const events = history.events;
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid]!.year <= base.year) lo = mid + 1;
    else hi = mid;
  }
  if (next !== undefined && year > base.year)
    interpolate(state, base, next, lossesUntil(events, lo, next.year));
  for (let i = lo; i < events.length && events[i]!.year <= year; i++) {
    applyEffects(state, events[i]!.effects);
  }
  return state;
}

/**
 * Every year of a history in turn, as `stateAt` gives it, for what has to be counted year by year.
 * It is one state, which changes from each year to the next: copy what should last.
 */
export function* everyYear(history: History): Generator<YearState, void, undefined> {
  const { events, snapshots, years } = history;
  let at = 0;
  for (let i = 0; i < snapshots.length; i++) {
    const base = snapshots[i]!;
    const next = snapshots[i + 1];
    const state = copyOf(base, base.year);
    while (at < events.length && events[at]!.year <= base.year) at++;
    const losses = next === undefined ? [] : lossesUntil(events, at, next.year);
    for (; state.year < (next?.year ?? years + 1); state.year++) {
      if (next !== undefined && state.year > base.year) interpolate(state, base, next, losses);
      for (; at < events.length && events[at]!.year <= state.year; at++) {
        applyEffects(state, events[at]!.effects);
      }
      yield state;
    }
  }
}
