import { dpow } from "../math/dmath";
import type { SimContext, SimState } from "./simulate";

/**
 * What happens more often in one world and less in another: in one rulers are murdered, in another
 * they fall in battle or end their days among monks; in one treasures travel with brides, in
 * another thieves have them. Each is a factor on its chance, drawn once for a world.
 */
export interface Habits {
  accident: number;
  murder: number;
  abdication: number;
  falls: number;
  taken: number;
  /** Treasures: brought by brides, stolen, given to the gods, sold, and made by the masters of a town. */
  brides: number;
  thieves: number;
  gifts: number;
  sales: number;
  masters: number;
  /** Works: rulers who have statues made of themselves, games for the crowd, towers to watch the sky, inns. */
  statues: number;
  games: number;
  sky: number;
  inns: number;
  /** Faiths: councils that change what one asks. */
  councils: number;
  /** Wars: over what a court lacks and a neighbour has. */
  prizes: number;
  /** Works of water: dikes, aqueducts and canals. */
  dikes: number;
  aqueducts: number;
  canals: number;
  /** How much rulers build at all, and how small a town walls itself in: these differ less. */
  works: number;
  walls: number;
}

/** A factor is at most so many times what is usual, and at least that part of it. */
const SPREAD = 3;
/** The mean of a factor drawn so (`(s - 1/s) / (2 ln s)`), taken out again: the average world stays the same. */
const MEAN = 1.2137;
/** The same for a factor that differs by the square root of it at most. */
const MILD_MEAN = 1.0513;

const habits = new WeakMap<SimState, Habits>();

export function habitsOf(ctx: SimContext): Habits {
  let mine = habits.get(ctx.state);
  if (mine === undefined) {
    const rng = ctx.rng("habits");
    const draw = (): number => dpow(SPREAD, 2 * rng.next() - 1) / MEAN;
    const mild = (): number => dpow(SPREAD, rng.next() - 0.5) / MILD_MEAN;
    mine = {
      accident: draw(),
      murder: draw(),
      abdication: draw(),
      falls: draw(),
      taken: draw(),
      brides: draw(),
      thieves: draw(),
      gifts: draw(),
      sales: draw(),
      masters: draw(),
      statues: draw(),
      games: draw(),
      sky: draw(),
      inns: draw(),
      councils: draw(),
      prizes: draw(),
      dikes: draw(),
      aqueducts: draw(),
      canals: draw(),
      works: mild(),
      walls: mild(),
    };
    habits.set(ctx.state, mine);
  }
  return mine;
}
