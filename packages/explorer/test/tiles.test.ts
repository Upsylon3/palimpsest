import { describe, expect, it } from "vitest";
import { fitCamera, type Viewport } from "../src/map/camera.js";
import {
  TILE_SIZE,
  TileCache,
  baseScale,
  cacheCapacityFor,
  maxTileLevel,
  tileLevel,
  visibleTiles,
} from "../src/map/tiles.js";

const world = { width: 2000, height: 1000 };

describe("tile pyramid", () => {
  it("has a base scale of 256 device px over the longer side", () => {
    expect(TILE_SIZE).toBe(256);
    expect(baseScale(world)).toBeCloseTo(256 / 2000, 15);
    expect(baseScale({ width: 500, height: 800 })).toBeCloseTo(256 / 800, 15);
  });

  it("goes up to 12 px/km at a dpr of 4", () => {
    expect(maxTileLevel(world)).toBe(Math.ceil(Math.log2((12 * 4) / baseScale(world))));
    expect(tileLevel(1e6, 4, world)).toBe(maxTileLevel(world));
    expect(tileLevel(1e-9, 1, world)).toBe(0);
  });

  it("only lists tiles with 0 <= tx, ty < 2^z, and only z = 0 tiles at fit zoom (256 px viewport)", () => {
    const vp: Viewport = { widthCss: 256, heightCss: 256, dpr: 1 };
    const c = fitCamera(world, vp);
    expect(c.scale).toBeCloseTo(baseScale(world), 15);
    expect(tileLevel(c.scale, 1, world)).toBe(0);
    expect(visibleTiles(c, vp, world)).toEqual([{ z: 0, tx: 0, ty: 0 }]);

    const zoomed = { ...c, scale: c.scale * 8, centerX: 300, centerY: 200 };
    const tiles = visibleTiles(zoomed, vp, world);
    expect(tiles.length).toBeGreaterThan(0);
    for (const t of tiles) {
      expect(t.z).toBe(3);
      expect(t.tx).toBeGreaterThanOrEqual(0);
      expect(t.ty).toBeGreaterThanOrEqual(0);
      expect(t.tx).toBeLessThan(2 ** t.z);
      expect(t.ty).toBeLessThan(2 ** t.z);
    }
  });

  it("uses one level at fit zoom on 1600 x 900 at dpr 2", () => {
    const vp: Viewport = { widthCss: 1600, heightCss: 900, dpr: 2 };
    const c = fitCamera(world, vp);
    const z = Math.ceil(Math.log2((c.scale * 2) / baseScale(world)));
    expect(tileLevel(c.scale, 2, world)).toBe(z);
    const tiles = visibleTiles(c, vp, world);
    expect(tiles.length).toBeGreaterThan(1);
    for (const t of tiles) expect(t.z).toBe(z);
  });

  it("skips the empty square beyond the map's shorter side", () => {
    const vp: Viewport = { widthCss: 256, heightCss: 256, dpr: 1 };
    const c = { ...fitCamera(world, vp), scale: baseScale(world) * 4 };
    const tiles = visibleTiles({ ...c, centerX: 1000, centerY: 500 }, vp, world);
    // The map is 2:1, so rows beyond y = 1000 (ty >= 2 at z = 2) are never listed.
    expect(tiles.every((t) => t.ty < 2)).toBe(true);
    const wide = visibleTiles(
      { centerX: 1000, centerY: 500, scale: baseScale(world) * 4 },
      { widthCss: 2048, heightCss: 2048, dpr: 1 },
      world,
    );
    expect(wide.length).toBe(4 * 2);
  });

  it("lists nothing when the view is entirely outside the map", () => {
    const vp: Viewport = { widthCss: 100, heightCss: 100, dpr: 1 };
    expect(visibleTiles({ centerX: -5000, centerY: -5000, scale: 1 }, vp, world)).toEqual([]);
  });
});

describe("TileCache", () => {
  const k = (tx: number) => ({ z: 2, tx, ty: 0 });

  it("evicts the least recently used tile", () => {
    const cache = new TileCache<string>(2);
    cache.set(k(0), "a");
    cache.set(k(1), "b");
    cache.set(k(2), "c");
    expect(cache.get(k(0))).toBeUndefined();
    expect(cache.get(k(1))).toBe("b");
    expect(cache.get(k(2))).toBe("c");
  });

  it("refreshes recency on get", () => {
    const cache = new TileCache<string>(2);
    cache.set(k(0), "a");
    cache.set(k(1), "b");
    expect(cache.get(k(0))).toBe("a");
    cache.set(k(2), "c");
    expect(cache.get(k(1))).toBeUndefined();
    expect(cache.get(k(0))).toBe("a");
  });

  it("replaces a value stored again under the same key without growing", () => {
    const cache = new TileCache<string>(2);
    cache.set(k(0), "a");
    cache.set(k(1), "b");
    cache.set(k(0), "a2");
    cache.set(k(2), "c");
    expect(cache.get(k(0))).toBe("a2");
    expect(cache.get(k(1))).toBeUndefined();
  });

  it("evicts the oldest entries when the capacity shrinks, and keeps all when it grows", () => {
    const cache = new TileCache<string>(4);
    for (let i = 0; i < 4; i++) cache.set(k(i), String(i));
    cache.get(k(0));
    cache.setCapacity(2);
    expect(cache.get(k(1))).toBeUndefined();
    expect(cache.get(k(2))).toBeUndefined();
    expect(cache.get(k(3))).toBe("3");
    expect(cache.get(k(0))).toBe("0");
    cache.setCapacity(10);
    cache.set(k(5), "5");
    cache.set(k(6), "6");
    expect(cache.get(k(3))).toBe("3");
    expect(cache.get(k(0))).toBe("0");
  });
});

describe("cache capacity rule", () => {
  it("is at least 192 and 1.5 x the visible tiles", () => {
    expect(cacheCapacityFor(0)).toBe(192);
    expect(cacheCapacityFor(100)).toBe(192);
    expect(cacheCapacityFor(200)).toBe(300);
    expect(cacheCapacityFor(201)).toBe(302);
  });

  it("covers a 1920 x 1080 viewport at dpr 2 at the coarsest point of a level", () => {
    const vp: Viewport = { widthCss: 1920, heightCss: 1080, dpr: 2 };
    const big = { width: 4000, height: 3000 };
    for (let z = 3; z <= 6; z++) {
      // Just above half the level's scale: the level's tiles are drawn at about 128 device px.
      const scale = (baseScale(big) * 2 ** (z - 1) * 1.0001) / vp.dpr;
      const tiles = visibleTiles({ centerX: 2000, centerY: 1500, scale }, vp, big);
      expect(tiles.length).toBeGreaterThan(0);
      expect(cacheCapacityFor(tiles.length)).toBeGreaterThanOrEqual(tiles.length);
    }
    const scale = (baseScale(big) * 2 ** 5 * 1.0001) / vp.dpr;
    const n = visibleTiles({ centerX: 2000, centerY: 1500, scale }, vp, big).length;
    expect(n).toBeGreaterThan(192);
  });
});

describe("tiles beyond the world", () => {
  const vp: Viewport = { widthCss: 1600, heightCss: 800, dpr: 1 };

  it("lists the tiles outside the map that the view shows, when asked", () => {
    // A 1600 x 800 view of a 1000 x 1000 map: bands to the left and right of the map.
    const square = { width: 1000, height: 1000 };
    const c = fitCamera(square, vp);
    const inside = visibleTiles(c, vp, square);
    const all = visibleTiles(c, vp, square, true);
    expect(all.length).toBeGreaterThan(inside.length);
    for (const k of inside) expect(all).toContainEqual(k);
    expect(all.some((k) => k.tx < 0)).toBe(true);
    expect(all.some((k) => k.tx >= 2 ** k.z)).toBe(true);
    // Every tile listed meets the view.
    const size = 1000 / 2 ** all[0]!.z;
    for (const k of all) {
      expect((k.tx + 1) * size).toBeGreaterThan(c.centerX - vp.widthCss / 2 / c.scale);
      expect(k.tx * size).toBeLessThan(c.centerX + vp.widthCss / 2 / c.scale);
    }
  });
});
