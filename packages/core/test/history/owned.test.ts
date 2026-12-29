import { describe, expect, it } from "vitest";
import {
  capitalsOf,
  provincesOf,
  setCapital,
  setOwner,
  setRealmAlive,
} from "../../src/history/owned";
import { createSimState } from "../../src/history/simulate";

describe("who holds what", () => {
  it("lists the provinces of a realm anew after every change", () => {
    const state = createSimState(6);
    setOwner(state, 4, 1);
    setOwner(state, 2, 1);
    setOwner(state, 3, 0);
    expect(provincesOf(state, 1)).toEqual([2, 4]);
    expect(provincesOf(state, 7)).toEqual([]);
    setOwner(state, 2, -1);
    expect(provincesOf(state, 1)).toEqual([4]);
  });

  it("lists the capitals of the realms that stand, anew after every change", () => {
    const state = createSimState(6);
    setRealmAlive(state, 0, true);
    setCapital(state, 0, 12);
    setRealmAlive(state, 1, true);
    setCapital(state, 1, -1);
    expect([...capitalsOf(state)]).toEqual([12]);
    setCapital(state, 1, 9);
    expect([...capitalsOf(state)]).toEqual([12, 9]);
    setRealmAlive(state, 0, false);
    expect([...capitalsOf(state)]).toEqual([9]);
  });
});
