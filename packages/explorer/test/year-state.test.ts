import { generateWorld, stateAt, type World } from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { createYearStates } from "../src/state/year-state.js";
import {
  HOVER_ROWS_MAX,
  cellFigures,
  hoverRows,
  provinceNameAt,
  settlementNear,
} from "../src/ui/map-info.js";
import { baseScale } from "../src/map/tiles.js";
import { chooseSymbols } from "../src/map/overlay/symbols.js";
import { buildOverlayScene, type OverlayScene } from "../src/map/overlay/overlay-scene.js";

describe("createYearStates", () => {
  let world: World;
  beforeAll(() => {
    world = generateWorld({ seed: "palimpsest", size: "tiny" });
  });

  it("returns the same object for a repeated year, and what stateAt returns", () => {
    const at = createYearStates(world);
    const a = at(120);
    expect(at(120)).toBe(a);
    expect(a).toEqual(stateAt(world.society.history, 120));
    for (const y of [0, world.society.history.years]) {
      expect(at(y)).toEqual(stateAt(world.society.history, y));
    }
  });

  it("keeps the most recently used years and evicts the least recently used beyond its capacity", () => {
    const at = createYearStates(world, 3);
    const [a, b, c] = [at(1), at(2), at(3)];
    expect(at(1)).toBe(a); // 1 is now the most recent: the order is 2, 3, 1
    at(4); // evicts 2
    expect(at(1)).toBe(a);
    expect(at(3)).toBe(c);
    expect(at(2)).not.toBe(b); // a new object, equal in content
    expect(at(2)).toEqual(b);
    expect(at.stats.size).toBeLessThanOrEqual(3);
  });

  it("defaults to a capacity of 8 and counts hits and misses", () => {
    const at = createYearStates(world);
    for (let y = 0; y < 8; y++) at(y);
    for (let y = 0; y < 8; y++) at(y);
    expect(at.stats).toMatchObject({ hits: 8, misses: 8, size: 8 });
    at(8); // the ninth year evicts year 0
    expect(at.stats.size).toBe(8);
    at(1);
    expect(at.stats.hits).toBe(9);
    at(0);
    expect(at.stats.misses).toBe(10);
  });

  it("keeps two years of different worlds apart", () => {
    const one = createYearStates(world, 2);
    const two = createYearStates(world, 2);
    expect(one(5)).not.toBe(two(5));
  });
});

describe("the hover panel's history rows", () => {
  let world: World;
  let overlay: OverlayScene;
  beforeAll(() => {
    world = generateWorld({ seed: "palimpsest", size: "tiny" });
    overlay = buildOverlayScene(world);
  });

  const rowsOf = (rows: [string, string][]): Record<string, string> => Object.fromEntries(rows);

  it("says Uninhabited for a province nobody lives in, and No realm with the people at the dawn", () => {
    const h = world.society.history;
    const dawn = stateAt(h, 0);
    const provinceOf = world.provinces.provinceOf;
    let seenPeople = false;
    let seenEmpty = false;
    for (let cell = 0; cell < provinceOf.length; cell++) {
      const p = provinceOf[cell]!;
      if (p < 0) continue;
      const rows = rowsOf(hoverRows(world, dawn, cell, -1));
      expect(rows["Province"]).toBe(provinceNameAt(world, p, 0) ?? "Unnamed");
      if (dawn.provincePeople[p]! >= 0) {
        seenPeople = true;
        expect(rows["Ruled by"]).toBe("No realm");
        expect(rows["People"]).toBeTruthy();
      } else {
        seenEmpty = true;
        expect(rows["Ruled by"]).toBe("Uninhabited");
        expect(rows["People"]).toBeUndefined();
      }
    }
    expect(seenPeople).toBe(true);
    expect(seenEmpty).toBe(true);
  });

  it("names the ruling realm at the viewed year and has no rows off the provinces", () => {
    const h = world.society.history;
    const present = stateAt(h, h.years);
    const provinceOf = world.provinces.provinceOf;
    const ruled = provinceOf.findIndex((p) => p >= 0 && present.provinceOwner[p]! >= 0);
    expect(ruled).toBeGreaterThanOrEqual(0);
    expect(rowsOf(hoverRows(world, present, ruled, -1))["Ruled by"]).toMatch(
      /^(Kingdom of|City of|Chiefdom of) | (Empire|Horde)$/,
    );
    const sea = provinceOf.findIndex((p) => p < 0);
    expect(hoverRows(world, present, sea, -1)).toEqual([]);
  });

  it("describes a settlement that stands and one in ruins, and none that is not there yet", () => {
    const h = world.society.history;
    const present = stateAt(h, h.years);
    const alive = h.settlements.find((s) => present.settlementAlive[s.id] === 1)!;
    const rows = rowsOf(hoverRows(world, present, alive.cell, alive.id));
    expect(rows["Settlement"]).toBe(world.society.names[alive.nameId]!.text);
    expect(rows["Role"]).toMatch(/^(Village|Town|City)$/);
    expect(rows["Population"]).toMatch(/^[\d,]+$/);

    // Before it was founded nothing is said of it.
    const young = h.settlements.find((s) => s.founded > 0)!;
    const before = stateAt(h, young.founded - 1);
    const none = rowsOf(hoverRows(world, before, young.cell, young.id));
    expect(none["Settlement"]).toBeUndefined();
  });

  it("finds the drawn settlement within 10 CSS px of a point, and only a drawn one", () => {
    const h = world.society.history;
    const present = stateAt(h, h.years);
    const scale = 0.8; // CSS px per km
    const level = 4;
    const alive = h.settlements.filter((s) => present.settlementAlive[s.id] === 1);
    const dims = { width: world.geography.mesh.width, height: world.geography.mesh.height };
    const drawn = chooseSymbols(
      h.settlements,
      overlay.settlementXY,
      present,
      level,
      baseScale(dims) * 2 ** level,
    );
    const target = drawn.find((s) => s.kind !== "ruin")!;
    const x = target.x;
    const y = target.y;
    // At level 0 only cities and capitals are drawn, so a village is not found.
    const village = alive.find(
      (s) => present.settlementRole[s.id] === 0 && !present.realmCapital.includes(s.id),
    );
    expect(village, "this world has a village that is not a seat").toBeDefined();
    const vx = overlay.settlementXY[2 * village!.id]!;
    const vy = overlay.settlementXY[2 * village!.id + 1]!;
    expect(settlementNear(world, overlay, present, 0, 0.1, vx, vy)).not.toBe(village!.id);
    // At a deep level, standing on a drawn symbol finds it; 11 px away finds nothing there.
    expect(settlementNear(world, overlay, present, level, scale, x, y)).toBe(target.id);
    // Nothing else is drawn within 24 tile px of it, so 9.9 CSS px off still finds it, 10.5 does not.
    expect(settlementNear(world, overlay, present, level, scale, x + 9.9 / scale, y)).toBe(
      target.id,
    );
    expect(settlementNear(world, overlay, present, level, scale, x + 10.5 / scale, y)).not.toBe(
      target.id,
    );
  });

  it("names a province only once its name is coined: Unnamed before, its name after", () => {
    const h = world.society.history;
    const dawn = stateAt(h, 0);
    const names = world.society.names;
    const features = world.society.features.province;
    const late = world.provinces.provinces.find(
      (p) =>
        dawn.provincePeople[p.id]! < 0 &&
        features[p.id]! >= 0 &&
        names[features[p.id]!]!.coinedYear > 0,
    );
    expect(late, "a province nobody lives in at the dawn and named later").toBeDefined();
    const finalName = names[features[late!.id]!]!.text;
    expect(provinceNameAt(world, late!.id, 0)).toBeNull();
    const rows = rowsOf(hoverRows(world, dawn, late!.cells[0]!, -1));
    expect(rows["Province"]).toBe("Unnamed");
    expect(Object.values(rows)).not.toContain(finalName);
    // The year it is coined and after, the name shows.
    const coined = names[features[late!.id]!]!.coinedYear;
    expect(provinceNameAt(world, late!.id, coined - 1)).toBeNull();
    expect(provinceNameAt(world, late!.id, coined)).toBe(finalName);
    // A cradle is settled and named at the dawn.
    const cradle = world.provinces.provinces.find((p) => dawn.provincePeople[p.id]! >= 0);
    expect(cradle, "a cradle at the dawn").toBeDefined();
    expect(names[features[cradle!.id]!]!.coinedYear).toBe(0);
    expect(rowsOf(hoverRows(world, dawn, cradle!.cells[0]!, -1))["Province"]).toBe(
      names[features[cradle!.id]!]!.text,
    );
  });

  it("keeps a sea or lake cell beside a settlement inside the reserved rows", () => {
    const h = world.society.history;
    const present = stateAt(h, h.years);
    const level = 4;
    const scale = 0.25; // 10 CSS px is 40 km
    const provinceOf = world.provinces.provinceOf;
    const mesh = world.geography.mesh;
    // A water cell whose centre lies within 10 CSS px of a settlement drawn at that level.
    let water = -1;
    let found = -1;
    for (let cell = 0; cell < provinceOf.length && water < 0; cell++) {
      if (provinceOf[cell]! >= 0) continue;
      const id = settlementNear(
        world,
        overlay,
        present,
        level,
        scale,
        mesh.x[cell]!,
        mesh.y[cell]!,
      );
      if (id >= 0) {
        water = cell;
        found = id;
      }
    }
    expect(water, "a water cell with a drawn settlement within reach").toBeGreaterThanOrEqual(0);
    // It is water: the panel's title for the cell is Sea or Lake.
    expect(["Sea", "Lake"]).toContain(cellFigures(world.geography, water)!.title);
    expect(present.settlementAlive[found]).toBe(1);
    const rows = rowsOf(hoverRows(world, present, water, found));
    expect(Object.keys(rows)).toEqual(["Settlement", "Role", "Population"]);
    expect(
      cellFigures(world.geography, water)!.rows.length + Object.keys(rows).length,
    ).toBeLessThanOrEqual(HOVER_ROWS_MAX);
  });

  it("never has more rows than the panel's reserved corner holds", () => {
    const h = world.society.history;
    const present = stateAt(h, h.years);
    const alive = h.settlements.find((s) => present.settlementAlive[s.id] === 1)!;
    const standing = h.landmarks.find((l) => present.landmarkState[l.id] === 2)!;
    let most = 0;
    for (let cell = 0; cell < world.geography.elevation.length; cell++) {
      const figures = cellFigures(world.geography, cell);
      if (figures === null) continue;
      const rows =
        figures.rows.length + hoverRows(world, present, cell, alive.id, standing.id).length;
      most = Math.max(most, rows);
    }
    expect(most).toBeLessThanOrEqual(HOVER_ROWS_MAX);
    expect(most).toBeGreaterThanOrEqual(HOVER_ROWS_MAX - 1);
  });
});

describe("the year-state memo", () => {
  it("a full drag asks the memo for at most one state per year", () => {
    const world = generateWorld({ seed: "palimpsest", size: "tiny" });
    const h = world.society.history;
    // A drag from the present to year 0 and back, a year at a time: one state per distinct year
    // on the way down, and the 8 latest are still held on the way back up.
    const at = createYearStates(world);
    for (let year = h.years; year >= 0; year--) at(year);
    for (let year = 0; year <= 7; year++) at(year);
    expect(at.stats.misses).toBe(h.years + 1);
    expect(at.stats.size).toBe(8);
    expect(at.stats.hits).toBe(8);
  });
});

// Timing checks run only in the slow suite (HISTORY_SLOW=1): under the parallel unit run they measure the load, not the code.
describe.skipIf(process.env.HISTORY_SLOW !== "1")("stateAt on a standard world", () => {
  it("builds a year's state in 5 ms (median)", () => {
    const world = generateWorld({ seed: "palimpsest", size: "standard" });
    const h = world.society.history;
    stateAt(h, h.years); // warm up
    const times: number[] = [];
    for (let year = 0; year <= h.years; year += 10) {
      const t0 = performance.now();
      stateAt(h, year);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const median = times[times.length >> 1]!;
    const worst = times[times.length - 1]!;
    console.log(
      `stateAt, standard, ${times.length} years: median ${median.toFixed(2)} ms, worst ${worst.toFixed(2)} ms`,
    );
    expect(median).toBeLessThanOrEqual(5);
    expect(worst).toBeLessThanOrEqual(25);
  });
});

describe("ruins on a standard world", () => {
  it('shows only "Ruins of X" for a settlement abandoned by the viewed year', () => {
    const world = generateWorld({ seed: "palimpsest", size: "standard" });
    const h = world.society.history;
    const present = stateAt(h, h.years);
    const ruin = h.settlements.find(
      (s) => s.abandoned >= 0 && s.abandoned <= h.years && present.settlementAlive[s.id] !== 1,
    );
    expect(ruin, "a settlement abandoned by the present").toBeDefined();
    const rows = Object.fromEntries(hoverRows(world, present, ruin!.cell, ruin!.id));
    // By its last name: names change with their language.
    const last = world.society.names[ruin!.names.at(-1)!.nameId]!;
    expect(rows["Settlement"]).toBe(`Ruins of ${last.text}`);
    expect(rows["Role"]).toBeUndefined();
    expect(rows["Population"]).toBeUndefined();
    // Before it was abandoned it stands.
    expect(ruin!.abandoned).toBeGreaterThan(0);
    const before = stateAt(h, ruin!.abandoned - 1);
    expect(before.settlementAlive[ruin!.id]).toBe(1);
    const standing = Object.fromEntries(hoverRows(world, before, ruin!.cell, ruin!.id));
    expect(standing["Role"]).toMatch(/^(Village|Town|City)$/);
  });
});
