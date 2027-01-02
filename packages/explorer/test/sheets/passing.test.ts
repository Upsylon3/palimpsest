import { NO_SHEET, offSheet, type Place, type SheetPlan } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { globeOver, rolled, screenOf, type GlobeCamera } from "../../src/globe/globe-camera.js";
import { gazeOf, seenIn } from "../../src/globe/look.js";
import { screenToWorld, worldToScreen } from "../../src/map/camera.js";
import { globeCamera, rollOn, sheetCamera, sheetFor } from "../../src/sheets/passing.js";
import { steeringOn } from "../../src/sheets/steering.js";

const R = 6371;
const VP = { widthCss: 800, heightCss: 600, dpr: 1 };
/** 40 degrees north, and the sheet with that place in its middle. */
const HOME: Place = { x: Math.cos(0.7), y: 0, z: Math.sin(0.7) };
const PLAN: SheetPlan = {
  middle: { x: R * HOME.x, y: 0, z: R * HOME.z },
  ...{ width: 0.94 * R, height: 0.94 * R },
  provinces: new Int32Array(0),
};

const onUnit = ({ x, y, z }: Place): Place => ({ x: x / R, y: y / R, z: z / R });
const kmApart = (a: Place, b: Place): number => R * Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** A place in the middle of the view, which is so many km wide. */
const view = (at: Place, km: number): GlobeCamera => globeOver(at, km / VP.widthCss);
/** A place in the upper right corner of the sheet, where north points far to the left. */
const CORNER = onUnit(offSheet(PLAN, R, { x: 0.9 * PLAN.width, y: 0.1 * PLAN.height }));

describe("passing from the globe to a sheet", () => {
  it("opens a land from 5,000 km on, lets go of it at 6,500, goes over to the next one, and leaves the open sea to the globe", () => {
    expect(sheetFor(view(HOME, 5200), VP, R, 0, null)).toBe(null);
    expect(sheetFor(view(HOME, 4900), VP, R, 0, null)).toBe(0);
    expect(sheetFor(view(HOME, 6400), VP, R, 0, 0)).toBe(0);
    expect(sheetFor(view(HOME, 6600), VP, R, 0, 0)).toBe(null);
    expect(sheetFor(view(HOME, 1000), VP, R, 1, 0)).toBe(1);
    expect(sheetFor(view(HOME, 1000), VP, R, NO_SHEET, 0)).toBe(null);
  });

  it("keeps the middle and the scale of the view on the way in and out, and lies as the sheet does", () => {
    const c = view(CORNER, 3000);
    const flat = sheetCamera(c, PLAN, R);
    const back = globeCamera(flat, PLAN, R);
    expect(kmApart(back.at, c.at)).toBeLessThan(0.01);
    expect(back.kmPerPx).toBeCloseTo(c.kmPerPx, 9);

    // What is straight above the middle on the sheet is so on the globe.
    const above = screenToWorld(flat, VP, 400, 280);
    expect(worldToScreen(flat, VP, above.x, above.y).sx).toBeCloseTo(400, 6);
    const on = screenOf(back, VP, R, onUnit(offSheet(PLAN, R, above)))!;
    expect(on.x).toBeCloseTo(400, 1);
    expect(on.y).toBeLessThan(281);
  });

  it("lays the globe out flat under the sheet: every place is where the turned sheet has it", () => {
    const c = view(CORNER, 3000);
    const turn = rollOn(c, PLAN, R);
    expect(Math.abs(turn)).toBeGreaterThan(0.1);
    const gaze = gazeOf(c, VP, R, { plan: PLAN, share: 1 });
    for (const [x, y] of [
      [100, 100],
      [3000, 3000],
      [5900, 1200],
    ] as const) {
      const { sx, sy } = worldToScreen(sheetCamera(c, PLAN, R), VP, x, y);
      const [dx, dy] = [sx - 400, sy - 300];
      const place = onUnit(offSheet(PLAN, R, { x, y }));
      const [right, up] = seenIn(gaze, place.x, place.y, place.z);
      // The page turns the sheet about the middle of the view, clockwise.
      expect(right).toBeCloseTo(Math.cos(turn) * dx - Math.sin(turn) * dy, 3);
      expect(-up).toBeCloseTo(Math.sin(turn) * dx + Math.cos(turn) * dy, 3);
    }
  });

  it("holds the place under the hand on a sheet, however the view is turned, and stops at its edge", () => {
    const steer = steeringOn(PLAN, VP, R);
    const c = rolled(view(CORNER, 1000), 0.4);
    const [from, to] = [
      { x: 120, y: 500 },
      { x: 300, y: 90 },
    ];
    const held = steer.placeAt(c, from)!;
    const seen = steer.pointOf(c, held)!;
    expect([seen.x, seen.y]).toEqual([expect.closeTo(from.x, 3), expect.closeTo(from.y, 3)]);
    const dragged = steer.drag(c, from, to);
    expect(kmApart(steer.placeAt(dragged, to)!, held)).toBeLessThan(0.1);
    expect(rollOn(dragged, PLAN, R)).toBeCloseTo(rollOn(c, PLAN, R), 6);
    const near = steer.zoom(c, from, 3);
    expect(near.kmPerPx).toBeCloseTo(c.kmPerPx / 3, 9);
    expect(kmApart(steer.placeAt(near, from)!, held)).toBeLessThan(0.1);
    const upright = steer.righted(c);
    expect(rollOn(upright, PLAN, R)).toBeCloseTo(0, 6);
    expect(steer.righted(upright)).toBe(upright);

    const far = steer.step(upright, 5000, 0);
    expect(sheetCamera(far, PLAN, R).centerX).toBeCloseTo(PLAN.width, 3);
  });
});
