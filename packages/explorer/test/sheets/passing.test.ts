import { NO_SHEET, offSheet, type Place, type SheetPlan } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { globeOver, screenOf, type GlobeCamera } from "../../src/globe/globe-camera.js";
import { screenToWorld, worldToScreen } from "../../src/map/camera.js";
import { globeCamera, sheetCamera, sheetFor } from "../../src/sheets/passing.js";

const R = 6371;
const VP = { widthCss: 800, heightCss: 600, dpr: 1 };
/** 40 degrees north, and the sheet with that place in its middle. */
const HOME: Place = { x: Math.cos(0.7), y: 0, z: Math.sin(0.7) };
const PLAN: SheetPlan = {
  middle: { x: R * HOME.x, y: 0, z: R * HOME.z },
  ...{ width: 0.94 * R, height: 0.94 * R },
  provinces: new Int32Array(0),
};

/** A place in the middle of the view, which is so many km wide. */
const view = (at: Place, km: number): GlobeCamera => globeOver(at, km / VP.widthCss);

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
    // A place in the upper right corner of the sheet, where north points far to the left.
    const { x, y, z } = offSheet(PLAN, R, { x: 0.9 * PLAN.width, y: 0.1 * PLAN.height });
    const c = view({ x: x / R, y: y / R, z: z / R }, 3000);
    const flat = sheetCamera(c, PLAN, R);
    const back = globeCamera(flat, PLAN, R);
    const km = R * Math.hypot(back.at.x - c.at.x, back.at.y - c.at.y, back.at.z - c.at.z);
    expect(km).toBeLessThan(0.01);
    expect(back.kmPerPx).toBeCloseTo(c.kmPerPx, 9);

    // What is straight above the middle on the sheet is so on the globe.
    const above = screenToWorld(flat, VP, 400, 280);
    expect(worldToScreen(flat, VP, above.x, above.y).sx).toBeCloseTo(400, 6);
    const place = offSheet(PLAN, R, above);
    const on = screenOf(back, VP, R, { x: place.x / R, y: place.y / R, z: place.z / R })!;
    expect(on.x).toBeCloseTo(400, 1);
    expect(on.y).toBeLessThan(281);
  });
});
