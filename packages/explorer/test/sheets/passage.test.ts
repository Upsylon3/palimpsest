import type { SheetPlan } from "@palimpsest/core";
import { expect, it } from "vitest";
import { globeOver } from "../../src/globe/globe-camera.js";
import { Passage, type SheetOver } from "../../src/sheets/passage.js";

const R = 6371;
const VP = { widthCss: 800, heightCss: 600, dpr: 1 };

/** A sheet that tells how strong it was drawn last; -1 while it is not seen. */
class Paper implements SheetOver {
  strength = -1;
  level = -1;
  isWhole = false;
  readonly plan: SheetPlan;

  constructor(x: number, y: number) {
    const side = 0.94 * R;
    this.plan = {
      middle: { x: R * x, y: R * y, z: 0 },
      ...{ width: side, height: side, provinces: new Int32Array(0) },
    };
  }
  draw(...[, , { strength, level }]: Parameters<SheetOver["draw"]>) {
    [this.strength, this.level] = [strength, level];
    return { pending: false, whole: this.isWhole };
  }
  hide(): void {
    this.strength = -1;
  }
}

it("brings a sheet up once it is drawn, the next one over it, and lets the last one go", () => {
  const camera = globeOver({ x: 1, y: 0, z: 0 }, 2);
  const [one, two] = [new Paper(1, 0), new Paper(0.8, 0.6)];
  const passage = new Passage(R);
  let now = 0;
  const run = (ms: number) => {
    const end = now + ms;
    let last = passage.draw(camera, VP, now);
    while (now < end) last = passage.draw(camera, VP, (now += 20));
    return last;
  };

  expect(run(100)).toEqual({ isChanging: false, whole: true, coversAll: false });
  // Not drawn yet: the globe stays as it is.
  passage.ask(one);
  run(300);
  expect([one.strength, passage.held, passage.under]).toEqual([0, null, null]);
  one.isWhole = true;
  run(200);
  expect(passage.held).toBe(one.plan);
  expect(one.strength).toBeGreaterThan(0.2);
  expect(passage.under!.share).toBe(one.strength);
  expect(run(400)).toEqual({ isChanging: false, whole: true, coversAll: true });
  expect([one.strength, passage.under!.share]).toEqual([1, 1]);
  // The globe is seen through the soft rim of a sheet, 30 px beyond the view here.
  const near = (one.plan.width / 2 - 800 - 60) / R;
  const atRim = globeOver({ x: Math.cos(near), y: Math.sin(near), z: 0 }, 2);
  expect(passage.draw(atRim, VP, now).coversAll).toBe(false);

  // One that takes too long comes all the same. What it lies over stays until it is there.
  passage.ask(two);
  run(500);
  expect([one.strength, two.strength]).toEqual([1, 0]);
  run(300);
  expect(two.strength).toBeGreaterThan(0.2);
  expect(two.level).toBeGreaterThan(one.level);
  expect([one.strength, passage.under!.share, passage.held]).toEqual([1, 1, two.plan]);
  expect(run(700).whole).toBe(false);
  expect([one.strength, two.strength]).toEqual([-1, 1]);

  passage.ask(null);
  run(200);
  expect(passage.held).toBe(null);
  expect(two.strength).toBeLessThan(0.8);
  expect(run(400)).toEqual({ isChanging: false, whole: true, coversAll: false });
  expect([two.strength, passage.under]).toEqual([-1, null]);
});
