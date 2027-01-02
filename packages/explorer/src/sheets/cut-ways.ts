import {
  kmApart,
  kmBetween,
  placeOf,
  walkBetween,
  type Frame,
  type RoundMesh,
  type Sheet,
} from "@palimpsest/core";
import type { Ways } from "../globe/lines.js";

/** Where a way crosses the rim is looked for in steps of 50 km on a full planet, as a share of the radius. */
const STEP = 0.0078;
/** A longer straight stretch turns every so many steps, as the ground does under it. */
const BEND = 20;

/**
 * The ways of a planet as far as they lie on a sheet, with the numbers of its cells. One that
 * leaves it goes on to the last cell there is, beyond the frame.
 */
export function cutWays(
  planet: RoundMesh,
  { turns, start, maxVolume }: Ways,
  { middle, width, height }: Frame,
  { placed, cellOf }: Sheet,
): Ways {
  const elsewhere = cellOf.length - 1;
  const step = STEP * planet.radius;
  /** No cell of the sheet lies farther from its middle, km. */
  const most = 0.6 * Math.hypot(width, height);
  const kmOff = (cell: number): number => kmBetween(planet, middle, placeOf(planet, cell));

  const out: number[] = [];
  const first = new Uint32Array(start.length);
  for (let id = 0; id + 1 < start.length; id++) {
    /** The last cell of the way that is on the sheet, -1 while it is elsewhere. */
    let on = -1;
    const write = (cell: number, isShip: number): void => {
      const turn = 2 * placed(cell) + isShip;
      if (out.length === first[id] || out.at(-1)! >> 1 !== turn >> 1) out.push(turn);
    };
    const goTo = (cell: number, isShip: number, isTurn: boolean): void => {
      if (placed(cell) === elsewhere) {
        if (on >= 0) write(on, isShip);
        on = -1;
        return;
      }
      if (on < 0) {
        if (out.length > first[id]!) out.push(-1);
        write(cell, 0);
      } else if (isTurn) write(cell, isShip);
      on = cell;
    };
    let to = turns[start[id]!]! >> 1;
    let toKm = kmOff(to);
    goTo(to, 0, true);
    for (let i = start[id]! + 1; i < start[id + 1]!; i++) {
      const [from, fromKm] = [to, toKm];
      const isShip = turns[i]! & 1;
      to = turns[i]! >> 1;
      toKm = kmOff(to);
      // Whatever lies between the two is at least so far from the middle.
      if ((fromKm + toKm - kmApart(planet, from, to)) / 2 > most) continue;
      let steps = 0;
      walkBetween(planet, from, to, step, (cell) => {
        goTo(cell, isShip, ++steps % BEND === 0);
        return true;
      });
      goTo(to, isShip, true);
    }
    first[id + 1] = out.length;
  }
  return { turns: Int32Array.from(out), start: first, maxVolume };
}
