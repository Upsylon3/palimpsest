import type { SimState } from "./simulate";

/*
 * Who holds what. History asks for a realm's provinces and for all capitals again and again, and
 * they change seldom, so the lists are kept until something in them changes. Therefore every change
 * goes through the three setters: the state shows these fields as read-only to everybody else.
 */

const lands = new WeakMap<SimState, number[][]>();
const seats = new WeakMap<SimState, Set<number>>();

/** Gives `province` to `realm`, -1 for nobody. */
export function setOwner(state: SimState, province: number, realm: number): void {
  (state.provinceOwner as Int32Array)[province] = realm;
  lands.delete(state);
}

/** Says whether `realm` stands; the number after the last realm's makes a new one. */
export function setRealmAlive(state: SimState, realm: number, alive: boolean): void {
  (state.realmAlive as number[])[realm] = alive ? 1 : 0;
  seats.delete(state);
}

/** Makes `settlement` the capital of `realm`, -1 for none. */
export function setCapital(state: SimState, realm: number, settlement: number): void {
  (state.realmCapital as number[])[realm] = settlement;
  seats.delete(state);
}

/** The provinces of `realm` now, ascending. Ask again after a change: this list stays as it was. */
export function provincesOf(state: SimState, realm: number): readonly number[] {
  let lists = lands.get(state);
  if (lists === undefined) {
    lists = [];
    for (let p = 0; p < state.provinceOwner.length; p++) {
      const owner = state.provinceOwner[p]!;
      if (owner >= 0) (lists[owner] ??= []).push(p);
    }
    lands.set(state, lists);
  }
  return lists[realm] ?? [];
}

/** The capitals of the realms that stand now. Ask again after a change: this set stays as it was. */
export function capitalsOf(state: SimState): ReadonlySet<number> {
  let set = seats.get(state);
  if (set === undefined) {
    set = new Set();
    for (let realm = 0; realm < state.realmCapital.length; realm++) {
      const capital = state.realmCapital[realm]!;
      if (state.realmAlive[realm] === 1 && capital >= 0) set.add(capital);
    }
    seats.set(state, set);
  }
  return set;
}
