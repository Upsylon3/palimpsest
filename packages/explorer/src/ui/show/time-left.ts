import { STAGES, type StageId, type WorldSettingsInput } from "@palimpsest/core";
import type { StageProgress } from "../../worker/protocol.js";
import { workOf } from "../pace.js";

/** The share of the land's work that is done when each of its stages has ended, on a usual world. */
const LAND_DONE: Partial<Record<StageId, number>> = {
  mesh: 0.1,
  plates: 0.12,
  elevation: 0.2,
  erosion: 0.3,
  climate: 0.35,
  hydrology: 0.4,
  biomes: 0.42,
  regions: 0.8,
  land: 0.85,
  provinces: 0.98,
  peoples: 1,
};
/** The first `y` years of a history of `n` take about (y / n) to this power of its work. */
const YEARS_POWER = 1.65;
/** Until this much is done, in seconds of the usual machine, it counts as fast as that machine. */
const TRUST = 0.05;

/** How far a world in the making is, and how long the rest will take at the pace of this run. */
export class TimeLeft {
  private readonly work: { land: number; history: number; map: number };
  /** Seconds of work on the usual machine: what was done when the worker last told, and what it does now. */
  private done = 0;
  private doing: number;
  private heard: number;
  private isLand = true;

  constructor(
    input: Omit<WorldSettingsInput, "seed">,
    private readonly start: number,
  ) {
    this.work = workOf(input);
    this.heard = start;
    this.doing = this.work.land * LAND_DONE.mesh!;
  }

  /** `now` is in ms, as are all times here. */
  hear({ stage, stageIndex, year, years }: StageProgress, now: number): void {
    const { land, history, map } = this.work;
    const lived = (y: number): number =>
      land + history * Math.min(1, y / (years ?? 1)) ** YEARS_POWER;
    this.heard = now;
    if (year !== undefined) {
      this.isLand = false;
      this.done = lived(year);
      this.doing = lived(year + 10) - this.done;
    } else if (stage === "history") {
      this.done = land + history;
      this.doing = map;
    } else {
      this.done = land * LAND_DONE[stage]!;
      const next = LAND_DONE[STAGES[stageIndex + 1]!];
      this.doing = next === undefined ? 0 : land * next - this.done;
    }
  }

  /** The share done, 0 to 1, and the seconds left: null while it is too early to tell. */
  read(now: number): { share: number; seconds: number | null } {
    const { land, history, map } = this.work;
    const total = land + history + map;
    const pace = ((this.heard - this.start) / 1000 + TRUST) / (this.done + TRUST);
    // What runs now goes on at that pace, but it is not done before the worker says so.
    const since = (now - this.heard) / 1000 / pace;
    const done = this.done + Math.min(0.95 * this.doing, since);
    const isEarly = this.isLand && this.done < LAND_DONE.elevation! * land;
    return { share: done / total, seconds: isEarly ? null : (total - done) * pace };
  }
}

/** Seconds left in words, as roughly as they are known. */
export function timeLeft(seconds: number | null): string {
  if (seconds === null) return "";
  if (seconds < 2.5) return "nearly there";
  if (seconds < 10) return `about ${Math.round(seconds)} seconds left`;
  if (seconds < 57) return `about ${5 * Math.round(seconds / 5)} seconds left`;
  const minutes = Math.round(seconds / 60);
  return minutes <= 1 ? "about a minute left" : `about ${minutes} minutes left`;
}
