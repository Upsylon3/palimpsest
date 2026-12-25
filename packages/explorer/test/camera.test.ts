import { describe, expect, it } from "vitest";
import {
  CLOSEST_KM,
  asideCamera,
  cameraFor,
  clearOf,
  fitCamera,
  flightPath,
  panBy,
  pinchCamera,
  screenToWorld,
  worldToScreen,
  zoomAt,
  zoomLimits,
  type Bounds,
  type Camera,
  type Viewport,
} from "../src/map/camera.js";

const world = { width: 2000, height: 1000 };
const vp: Viewport = { widthCss: 1280, heightCss: 720, dpr: 1 };

/** A small deterministic generator, so the tests need no randomness from the platform. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe("camera", () => {
  it("fits the whole map, centered", () => {
    const c = fitCamera(world, vp);
    expect(c.centerX).toBe(1000);
    expect(c.centerY).toBe(500);
    expect(c.scale).toBeCloseTo(Math.min(1280 / 2000, 720 / 1000), 12);
    const topLeft = worldToScreen(c, vp, 0, 0);
    const bottomRight = worldToScreen(c, vp, 2000, 1000);
    expect(topLeft.sx).toBeGreaterThanOrEqual(-1e-9);
    expect(topLeft.sy).toBeGreaterThanOrEqual(-1e-9);
    expect(bottomRight.sx).toBeLessThanOrEqual(1280 + 1e-9);
    expect(bottomRight.sy).toBeLessThanOrEqual(720 + 1e-9);
    // The limiting side touches the window edges.
    expect(topLeft.sx).toBeCloseTo(0, 9);
    expect(bottomRight.sx).toBeCloseTo(1280, 9);
  });

  it("limits zoom to 0.9 x the fit scale and 12 px per km", () => {
    const fit = fitCamera(world, vp).scale;
    const lim = zoomLimits(world, vp);
    expect(lim.min).toBeCloseTo(0.9 * fit, 12);
    expect(lim.max).toBe(12);
  });

  it("round-trips screen<->world at dpr 1, 1.25, 1.5 and 2 within 1e-9", () => {
    for (const dpr of [1, 1.25, 1.5, 2]) {
      const v: Viewport = { ...vp, dpr };
      const c: Camera = { centerX: 733.3, centerY: 412.9, scale: 3.7 };
      const next = lcg(7);
      for (let i = 0; i < 50; i++) {
        const sx = next() * v.widthCss;
        const sy = next() * v.heightCss;
        const w = screenToWorld(c, v, sx, sy);
        const back = worldToScreen(c, v, w.x, w.y);
        expect(Math.abs(back.sx - sx)).toBeLessThan(1e-9);
        expect(Math.abs(back.sy - sy)).toBeLessThan(1e-9);
      }
    }
  });

  it("keeps the world point under the cursor fixed when zooming (+-1e-9 km)", () => {
    const lim = zoomLimits(world, vp);
    const next = lcg(11);
    let c = fitCamera(world, vp);
    for (let i = 0; i < 100; i++) {
      const sx = next() * vp.widthCss;
      const sy = next() * vp.heightCss;
      const factor = 0.8 + next() * 0.6;
      const before = screenToWorld(c, vp, sx, sy);
      const scaled = zoomAt(c, vp, sx, sy, factor, lim);
      const after = screenToWorld(scaled, vp, sx, sy);
      expect(Math.abs(after.x - before.x)).toBeLessThan(1e-9);
      expect(Math.abs(after.y - before.y)).toBeLessThan(1e-9);
      c = scaled;
    }
  });

  it("returns the same camera for a zoom factor of 1", () => {
    const lim = zoomLimits(world, vp);
    const c: Camera = { centerX: 640, centerY: 300, scale: 2.5 };
    expect(zoomAt(c, vp, 100, 200, 1, lim)).toEqual(c);
  });

  it("clamps zoom to its limits and stays finite after 500 random wheel factors in [0.2, 5]", () => {
    const lim = zoomLimits(world, vp);
    const next = lcg(3);
    let c = fitCamera(world, vp);
    for (let i = 0; i < 500; i++) {
      const factor = 0.2 + next() * 4.8;
      c = zoomAt(c, vp, next() * vp.widthCss, next() * vp.heightCss, factor, lim);
      expect(
        Number.isFinite(c.centerX) && Number.isFinite(c.centerY) && Number.isFinite(c.scale),
      ).toBe(true);
      expect(c.scale).toBeGreaterThanOrEqual(lim.min * (1 - 1e-12));
      expect(c.scale).toBeLessThanOrEqual(lim.max * (1 + 1e-12));
    }
  });

  it("clamps the center inside the map when panning far away", () => {
    const c = fitCamera(world, vp);
    const far = panBy(c, 1e9, -1e9, world);
    expect(far.centerX).toBeGreaterThanOrEqual(0);
    expect(far.centerX).toBeLessThanOrEqual(2000);
    expect(far.centerY).toBeGreaterThanOrEqual(0);
    expect(far.centerY).toBeLessThanOrEqual(1000);
    const back = panBy(c, -1e9, 1e9, world);
    expect(back.centerX).toBeLessThanOrEqual(2000);
    expect(back.centerY).toBeGreaterThanOrEqual(0);
    expect(far.scale).toBe(c.scale);
  });

  it("moves the content with the drag: a drag to the right moves the center left", () => {
    const c: Camera = { centerX: 1000, centerY: 500, scale: 2 };
    const moved = panBy(c, 100, 40, world);
    expect(moved.centerX).toBeCloseTo(950, 12);
    expect(moved.centerY).toBeCloseTo(480, 12);
  });
});

describe("making way for a panel", () => {
  // A phone with a page as a sheet over its lower part.
  const phone: Viewport = { widthCss: 390, heightCss: 844, dpr: 3 };
  const sheet = { left: 0, top: 0, right: 0, bottom: 530 };

  it("moves a place no farther than it takes to have it well clear of what covers it", () => {
    // The sheet begins at 314: what is under it or just above it moves up, the rest stays.
    for (const y of [300, 520, 800]) {
      const { x, y: to } = clearOf({ x: 200, y }, phone, sheet);
      expect(x).toBe(200);
      expect(to).toBeCloseTo(314 * 0.6, 9);
    }
    expect(clearOf({ x: 200, y: 200 }, phone, sheet)).toEqual({ x: 200, y: 200 });
    // Beside a panel on the right it moves to the left, by 160 px and not by a share of so much room.
    const panel = { left: 0, top: 0, right: 380, bottom: 0 };
    expect(clearOf({ x: 1250, y: 700 }, vp, panel)).toEqual({ x: 740, y: 700 });
  });

  it("shows a place at the very edge of the map above the sheet, and drags on from there", () => {
    const south: Bounds = [990, 960, 1010, 1000];
    const c = cameraFor(south, phone, sheet, world);
    expect(worldToScreen(c, phone, 1000, 980).sy).toBeCloseTo(157, 6);
    expect(c.centerY).toBeGreaterThan(world.height);
    // A drag does not throw it back onto the map, and takes it no farther out.
    expect(panBy(c, 0, 10, world).centerY).toBeCloseTo(c.centerY - 10 / c.scale, 9);
    expect(panBy(c, 0, -10, world).centerY).toBe(c.centerY);
  });
});

describe("asideCamera", () => {
  const vp: Viewport = { widthCss: 1000, heightCss: 500, dpr: 1 };
  const inset = { left: 200, top: 0, right: 0, bottom: 0 };
  const whole = fitCamera(world, vp);
  const landFrom = (west: number, east: number): Bounds => [
    screenToWorld(whole, vp, west, 0).x,
    0,
    screenToWorld(whole, vp, east, 0).x,
    world.height,
  ];
  const movedBy = (c: Camera): number => (whole.centerX - c.centerX) * c.scale;

  it("moves the land out from under what covers the left, as far as the other side has sea", () => {
    expect(movedBy(asideCamera(world, vp, inset, landFrom(150, 700)))).toBeCloseTo(50);
    expect(movedBy(asideCamera(world, vp, inset, landFrom(150, 960)))).toBeCloseTo(28);
    // Nothing is hidden, or nothing can be done: the whole map stays in the middle.
    expect(asideCamera(world, vp, inset, landFrom(250, 700))).toEqual(whole);
    expect(asideCamera(world, vp, inset, landFrom(150, 995))).toEqual(whole);
  });
});

describe("cameraFor", () => {
  // A card on the left and the timeline's bar along the bottom.
  const inset = { left: 380, top: 0, right: 0, bottom: 124 };

  it("fits a place beside the panel", () => {
    const place = [300, 200, 900, 500] as const;
    const c = cameraFor(place, vp, inset, world);
    const a = worldToScreen(c, vp, place[0], place[1]);
    const b = worldToScreen(c, vp, place[2], place[3]);
    expect(a.sx).toBeGreaterThan(380);
    expect(a.sy).toBeGreaterThan(0);
    expect(b.sx).toBeLessThan(1280);
    expect(b.sy).toBeLessThan(720 - 124);
    // One village does not fill the map: the land round it says where it is.
    const village = cameraFor([500, 500, 501, 501], vp, inset, world);
    expect((720 - 124) / village.scale).toBeGreaterThanOrEqual(CLOSEST_KM);
  });

  it("flies from where the map is to the place, and out on the way when it is far", () => {
    const from: Camera = { centerX: 200, centerY: 300, scale: 3 };
    const to: Camera = { centerX: 1700, centerY: 800, scale: 2 };
    const at = flightPath(from, to, vp);
    expect(at(0).centerX).toBeCloseTo(from.centerX, 9);
    expect(at(0).scale).toBeCloseTo(from.scale, 9);
    expect(at(1)).toEqual(to);
    expect(at(0.9999).centerX).toBeCloseTo(to.centerX, 0);
    expect(at(0.5).scale).toBeLessThan(1.5);
    // A zoom on the spot is a flight too.
    expect(flightPath(from, { ...from, scale: 6 }, vp)(0.5).centerX).toBe(from.centerX);
  });
});

describe("pinchCamera", () => {
  const lim = zoomLimits(world, vp);
  const start: Camera = { centerX: 900, centerY: 400, scale: 0.8 };
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
    Math.hypot(a.x - b.x, a.y - b.y);

  it("keeps the world point under the midpoint under the new midpoint", () => {
    const before = [
      { x: 400, y: 300 },
      { x: 600, y: 360 },
    ] as const;
    const after = [
      { x: 500, y: 250 },
      { x: 860, y: 430 },
    ] as const;
    const anchor = screenToWorld(start, vp, 500, 330);
    const next = pinchCamera(start, vp, before, after, lim);
    const now = screenToWorld(next, vp, 680, 340);
    expect(Math.abs(now.x - anchor.x)).toBeLessThan(1e-9);
    expect(Math.abs(now.y - anchor.y)).toBeLessThan(1e-9);
  });

  it("scales by the ratio of the distances between the pointers", () => {
    const before = [
      { x: 400, y: 300 },
      { x: 600, y: 300 },
    ] as const;
    const after = [
      { x: 350, y: 300 },
      { x: 700, y: 300 },
    ] as const;
    const next = pinchCamera(start, vp, before, after, lim);
    expect(next.scale / start.scale).toBeCloseTo(
      dist(after[0], after[1]) / dist(before[0], before[1]),
      12,
    );
  });

  it("does not change the camera when the pointers keep their places", () => {
    const pts = [
      { x: 400, y: 300 },
      { x: 700, y: 400 },
    ] as const;
    const next = pinchCamera(start, vp, pts, pts, lim);
    expect(next.scale).toBeCloseTo(start.scale, 12);
    expect(next.centerX).toBeCloseTo(start.centerX, 9);
    expect(next.centerY).toBeCloseTo(start.centerY, 9);
  });

  it("respects the zoom limits and stays finite for coincident pointers", () => {
    const close = [
      { x: 600, y: 300 },
      { x: 601, y: 300 },
    ] as const;
    const far = [
      { x: 0, y: 300 },
      { x: 1280, y: 300 },
    ] as const;
    expect(pinchCamera(start, vp, close, far, lim).scale).toBe(lim.max);
    expect(pinchCamera(start, vp, far, close, lim).scale).toBe(lim.min);
    const same = [
      { x: 5, y: 5 },
      { x: 5, y: 5 },
    ] as const;
    const next = pinchCamera(start, vp, same, far, lim);
    expect(Number.isFinite(next.centerX) && Number.isFinite(next.scale)).toBe(true);
    expect(next.scale).toBe(start.scale);
  });
});
