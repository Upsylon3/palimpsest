import type { Place } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import {
  dragGlobe,
  globeLimits,
  globeOver,
  globeWith,
  placeUnder,
  screenOf,
  stepGlobe,
  turnPath,
  zoomGlobe,
  type GlobeCamera,
} from "../../src/globe/globe-camera.js";

const R = 6371;
const VP = { widthCss: 800, heightCss: 600, dpr: 1 };

/** The whole globe with this latitude and longitude, in degrees, in the middle. */
function facing(lat: number, lon: number): GlobeCamera {
  const [a, b] = [(lat * Math.PI) / 180, (lon * Math.PI) / 180];
  const at: Place = {
    x: Math.cos(a) * Math.cos(b),
    y: Math.cos(a) * Math.sin(b),
    z: Math.sin(a),
  };
  return globeOver(at, 24);
}

/** The angle between two places. */
const apart = (a: Place, b: Place): number =>
  Math.acos(Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));

describe("the camera of the globe", () => {
  it("keeps the place that was grabbed under the pointer, also over a pole and across 180 degrees", () => {
    for (const start of [facing(0, 0), facing(85, 10), facing(-5, 179)]) {
      const grabbed = placeUnder(start, VP, R, { x: 300, y: 200 })!;
      const turned = dragGlobe(start, VP, R, { x: 300, y: 200 }, { x: 420, y: 330 });
      const zoomed = zoomGlobe(turned, VP, R, { x: 420, y: 330 }, 3);
      for (const camera of [turned, zoomed]) {
        const on = screenOf(camera, VP, R, grabbed)!;
        expect(on.x).toBeCloseTo(420, 3);
        expect(on.y).toBeCloseTo(330, 3);
      }
    }
  });

  it("zooms about a place and turns by the keys without tipping north, as far as a pole", () => {
    const start = facing(60, 170);
    const on = { x: 520, y: 190 };
    const near = zoomGlobe(start, VP, R, on, 4);
    const seen = screenOf(near, VP, R, placeUnder(start, VP, R, on)!)!;
    expect(Math.hypot(seen.x - on.x, seen.y - on.y)).toBeLessThan(0.5);
    expect(apart(near.up, facing(0, 0).up)).toBeCloseTo(Math.asin(near.at.z), 9);

    const east = stepGlobe(start, R, 60, 0);
    expect(apart(east.at, placeUnder(start, VP, R, { x: 460, y: 300 })!)).toBeLessThan(0.05);
    let north = start;
    for (let i = 0; i < 9; i++) north = stepGlobe(north, R, 0, 60);
    expect(north.at.z).toBeGreaterThan(0.999);
    expect(Math.atan2(north.at.y, north.at.x)).toBeCloseTo((170 * Math.PI) / 180, 9);
    for (const { at, up } of [near, east, north]) expect(up).toEqual(globeOver(at, 1).up);
  });

  it("shows a place beside the panels with north up, or in the middle where a pole is too near", () => {
    const free = { x: 560, y: 240 };
    const beside = { x: 790, y: 300 };
    for (const [lat, lon, x] of [
      [0, 0, 562],
      [48, 30, 562],
      [-61, 179, 400],
    ] as const) {
      const { at: place } = facing(lat, lon);
      const near = globeWith(place, free, 2, VP, R);
      const seen = screenOf(near, VP, R, place)!;
      expect(Math.hypot(seen.x - free.x, seen.y - free.y)).toBeLessThan(0.5);
      expect(near.up).toEqual(globeOver(near.at, 1).up);
      const { farthest } = globeLimits(VP, R);
      const whole = globeWith(place, beside, farthest, VP, R);
      expect(screenOf(whole, VP, R, place)!.x).toBeCloseTo(x, 0);
    }
  });

  it("flies the short way round and arrives with north up, whatever way was up before", () => {
    const from = dragGlobe(facing(60, 170), VP, R, { x: 200, y: 200 }, { x: 500, y: 400 });
    const to = facing(50, -160);
    const path = turnPath(from, to, VP, R);
    let way = 0;
    for (let i = 1; i <= 100; i++) way += apart(path((i - 1) / 100).at, path(i / 100).at);
    expect(way).toBeCloseTo(apart(from.at, to.at), 3);
    expect(path(0).up.x).toBeCloseTo(from.up.x, 9);
    expect(path(1)).toEqual(to);
    expect(apart(path(0.9999).up, to.up)).toBeLessThan(0.01);
  });
});
