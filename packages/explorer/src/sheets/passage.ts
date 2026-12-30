import type { SheetPlan } from "@palimpsest/core";
import type { GlobeCamera } from "../globe/globe-camera.js";
import { worldToScreen, type Camera, type Viewport } from "../map/camera.js";
import { RIM_PX } from "../map/map-painter.js";
import { rollOn, sheetCamera } from "./passing.js";

/** How a sheet lies over the globe. */
export interface Lying {
  /** From 0, not seen at all, to 1. */
  strength: number;
  /** How far it is turned about the middle of the view, radians, clockwise. */
  turn: number;
  /** What lies higher covers the others. */
  level: number;
}

/** A sheet that can lie over the globe. */
export interface SheetOver {
  plan: SheetPlan;
  /** Draws it. `whole` when all that is in view of it was there. */
  draw(camera: Camera, vp: Viewport, lying: Lying): { pending: boolean; whole: boolean };
  /** It is not seen any more. */
  hide(): void;
}

/** So long a sheet takes to come up or to go, ms, while the globe unrolls under it. */
const PASS_MS = 400;
/** One that is not all drawn yet comes up after this time all the same, ms. */
const WAIT_MS = 600;
/** A frame that took longer counts for no more than this, ms. */
const LONGEST_FRAME_MS = 50;
/** A sheet turned less than this lies straight, radians. */
const STRAIGHT = 1e-4;

/** It sets off and lands gently. */
const gently = (t: number): number => t * t * (3 - 2 * t);

/**
 * The sheets over a globe as time goes on. The one that is asked for comes up once it is drawn,
 * over the one before, which stays until it is there. While none is asked for the last one goes,
 * and the globe is round again.
 */
export class Passage {
  /** The sheets in view, the highest last, and how far each has come up. */
  private lying: { sheet: SheetOver; share: number }[] = [];
  /** The one that comes up or is there. */
  private goal: SheetOver | null = null;
  /** The one that is asked for, but not drawn yet, and since when. */
  private coming: { sheet: SheetOver; since: number | null } | null = null;
  /** How far the globe has unrolled, and under which sheet. */
  private flat = 0;
  private plan: SheetPlan | null = null;
  private last = -Infinity;

  constructor(private readonly radius: number) {}

  /** The sheet that is to lie over the globe from now on; null for the globe alone. */
  ask(sheet: SheetOver | null): void {
    if (sheet === (this.coming?.sheet ?? this.goal)) return;
    if (this.coming !== null && !this.isLying(this.coming.sheet)) this.coming.sheet.hide();
    this.coming = null;
    if (sheet === null || this.isLying(sheet)) this.goal = sheet;
    else this.coming = { sheet, since: null };
  }

  /** The sheet that the reader moves, null while it is the globe. */
  get held(): SheetPlan | null {
    return this.goal?.plan ?? null;
  }

  /** How the globe lies under the sheet. */
  get under(): { plan: SheetPlan; share: number } | null {
    return this.plan === null ? null : { plan: this.plan, share: gently(this.flat) };
  }

  /**
   * Draws the sheets for a view at a time, ms; `isAtOnce` where nothing is to move by itself. Tells
   * whether they go on changing, whether all that is asked for was seen whole, and whether a sheet
   * covers all of the globe.
   */
  draw(
    camera: GlobeCamera,
    vp: Viewport,
    now: number,
    isAtOnce = false,
  ): { isChanging: boolean; whole: boolean; coversAll: boolean } {
    const by = isAtOnce ? 1 : Math.min(now - this.last, LONGEST_FRAME_MS) / PASS_MS;
    this.last = now;
    const { coming } = this;
    let isPending = false;
    if (coming !== null) {
      coming.since ??= now;
      const { whole } = this.drawOne(coming.sheet, 0, this.lying.length, camera, vp);
      if (whole || now - coming.since > WAIT_MS) {
        this.lying.push({ sheet: coming.sheet, share: 0 });
        this.goal = coming.sheet;
        this.coming = null;
      }
    }

    const { goal } = this;
    const at = this.lying.findIndex(({ sheet }) => sheet === goal);
    if (goal !== null) this.plan = goal.plan;
    this.flat = Math.min(1, Math.max(0, this.flat + (goal === null ? -by : by)));
    if (this.flat === 0) this.plan = null;
    this.lying.forEach((one, i) => {
      if (i === at) one.share = Math.min(1, one.share + by);
      // What lies under the goal stays until that is there.
      else if (i > at || this.lying[at]!.share === 1) one.share = Math.max(0, one.share - by);
    });
    for (const { sheet, share } of this.lying) if (share === 0 && sheet !== goal) sheet.hide();
    this.lying = this.lying.filter(({ sheet, share }) => share > 0 || sheet === goal);

    let whole = coming === null;
    let coversAll = false;
    this.lying.forEach(({ sheet, share }, level) => {
      const drawn = this.drawOne(sheet, gently(share), level, camera, vp);
      isPending ||= drawn.pending;
      if (sheet !== goal) return;
      whole &&= drawn.whole;
      coversAll = share === 1 && drawn.whole && this.isUnder(sheet.plan, camera, vp);
    });
    const isMoving =
      this.coming !== null ||
      this.lying.some(({ sheet, share }) => sheet !== goal || share < 1) ||
      (this.flat > 0 && this.flat < 1);
    return { isChanging: isMoving || isPending, whole, coversAll };
  }

  private isLying(sheet: SheetOver): boolean {
    return this.lying.some((one) => one.sheet === sheet);
  }

  private drawOne(
    sheet: SheetOver,
    strength: number,
    level: number,
    camera: GlobeCamera,
    vp: Viewport,
  ): { pending: boolean; whole: boolean } {
    const turn = rollOn(camera, sheet.plan, this.radius);
    return sheet.draw(sheetCamera(camera, sheet.plan, this.radius), vp, { strength, turn, level });
  }

  /** Whether all that is in view lies on a sheet, within its soft rim. */
  private isUnder(plan: SheetPlan, camera: GlobeCamera, vp: Viewport): boolean {
    if (Math.abs(rollOn(camera, plan, this.radius)) > STRAIGHT) return false;
    const flat = sheetCamera(camera, plan, this.radius);
    const first = worldToScreen(flat, vp, 0, 0);
    const last = worldToScreen(flat, vp, plan.width, plan.height);
    if (Math.max(first.sx, first.sy) > -RIM_PX) return false;
    return last.sx >= vp.widthCss + RIM_PX && last.sy >= vp.heightCss + RIM_PX;
  }
}
