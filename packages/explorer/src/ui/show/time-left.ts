import type { StageId, WorldSettingsInput } from "@palimpsest/core";
import type { StageProgress } from "../../worker/protocol.js";
import { workOf } from "../pace.js";

/**
 * What the stages take beside `workOf(...).land`, measured in the browser on standard and deep
 * worlds: "regions" with the lines of the atlas, which are drawn as soon as the land lies.
 */
const STAGE: Record<Exclude<StageId, "history">, number> = {
  mesh: 0.17,
  plates: 0.065,
  elevation: 0.23,
  erosion: 0.27,
  climate: 0.07,
  hydrology: 0.045,
  biomes: 0.005,
  regions: 0.42,
  land: 0.01,
  provinces: 0.06,
  peoples: 0.07,
};
const LAND_STAGES = Object.keys(STAGE) as (keyof typeof STAGE)[];
/** The rest of the map, beside the land; and the history, beside `workOf(...).history`. */
const MAP = 0.36;
const HISTORY = 0.78;
/** The first y of n years take about (y / n) to this power of the history's time. */
const YEARS_POWER = 1.9;
/** Until this much is done, in seconds of the usual machine, a run counts as fast as that. */
const TRUST = 0.05;

/** How far a world in the making is, and how long the rest will take at the pace of this run. */
export class TimeLeft {
  /** All in seconds of the usual machine: the parts, what is done, and what is being done. */
  private readonly land: number;
  private readonly landEnd: number;
  private readonly history: number;
  private readonly total: number;
  private done = 0;
  private doing: number;
  private heard: number;

  /** `start` and every other time here is in ms. */
  constructor(
    input: Omit<WorldSettingsInput, "seed">,
    private readonly start: number,
  ) {
    const { land, history } = workOf(input);
    this.land = land;
    this.landEnd = land * LAND_STAGES.reduce((sum, stage) => sum + STAGE[stage], 0);
    this.history = HISTORY * history;
    this.total = this.landEnd + this.history + MAP * land;
    this.doing = land * STAGE.mesh;
    this.heard = start;
  }

  hear({ stage, year, years }: StageProgress, now: number): void {
    this.heard = now;
    if (stage !== "history") {
      const next = LAND_STAGES.indexOf(stage) + 1;
      const past = LAND_STAGES.slice(0, next).reduce((sum, name) => sum + STAGE[name], 0);
      this.done = this.land * past;
      const name = LAND_STAGES[next];
      this.doing = name ? this.land * STAGE[name] : 0;
      return;
    }
    const lived = (y: number): number =>
      this.landEnd + this.history * Math.min(1, y / (years ?? 1)) ** YEARS_POWER;
    this.done = year === undefined ? this.landEnd + this.history : lived(year);
    this.doing = (year === undefined ? this.total : lived(year + 10)) - this.done;
  }

  /** The share that is done, 0 to 1, and the seconds left: null while it is too early to tell. */
  read(now: number): { share: number; seconds: number | null } {
    const pace = ((this.heard - this.start) / 1000 + TRUST) / (this.done + TRUST);
    // What is being done goes on at that pace, but is not over before the worker says so.
    const done = this.done + Math.min(0.95 * this.doing, (now - this.heard) / 1000 / pace);
    const isEarly = this.done < this.land * (STAGE.mesh + STAGE.plates + STAGE.elevation) - 1e-9;
    return { share: done / this.total, seconds: isEarly ? null : (this.total - done) * pace };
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
