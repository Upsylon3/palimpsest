import { describe, expect, it } from "vitest";
import { meshFromData, meshToData } from "../../src/geometry/flat-mesh";
import type { RoundMesh } from "../../src/geometry/mesh";
import {
  cellAway,
  kmApart,
  openOcean,
  walkBetween,
  wayTo,
  type Place,
} from "../../src/geometry/place";
import { createRoundMesh, roundMeshOf } from "../../src/geometry/round-mesh";
import { createStreams } from "../../src/rng/streams";

/** A tenth of the Earth's radius: some 3,700 cells of 40 km. */
const R = 637.1;
const mesh = createRoundMesh({ radius: R, spacing: 40 }, createStreams("round")("mesh"));

const at = (latitude: number, longitude: number): Place => {
  const [lat, lon] = [(latitude * Math.PI) / 180, (longitude * Math.PI) / 180];
  const out = R * Math.cos(lat);
  return { x: out * Math.cos(lon), y: out * Math.sin(lon), z: R * Math.sin(lat) };
};
const [NORTH, SOUTH] = [at(90, 0), at(-90, 0)];
const neighboursOf = (m: RoundMesh, c: number): number[] =>
  Array.from(m.neighborList.subarray(m.neighborStart[c]!, m.neighborStart[c + 1]!));
const cells = Array.from({ length: mesh.cellCount }, (_, c) => c);

describe("a round map", () => {
  it("covers the whole planet once, and every border has two sides", () => {
    expect(mesh.cellCount).toBe(3681);
    // On a closed surface: cells - borders + corners = 2.
    expect(mesh.cellCount - mesh.neighborList.length / 2 + mesh.cornerX.length).toBe(2);
    const share = mesh.area.reduce((a, b) => a + b) / (4 * Math.PI * R * R);
    expect(share).toBeGreaterThan(0.99);
    expect(share).toBeLessThanOrEqual(1);
    const oneSided = cells.filter((c) =>
      neighboursOf(mesh, c).some((q) => !neighboursOf(mesh, q).includes(c)),
    );
    expect(oneSided).toEqual([]);
  });

  it("finds the nearest cell anywhere, at the poles and the date line too", () => {
    const nearestByLooking = (p: Place): number => {
      const dot = (c: number): number =>
        mesh.spaceX[c]! * p.x + mesh.spaceY[c]! * p.y + mesh.spaceZ[c]! * p.z;
      return cells.reduce((best, c) => (dot(c) > dot(best) ? c : best), 0);
    };
    const rng = createStreams("round")("places");
    const somewhere = (): Place => at(rng.range(-90, 90), rng.range(-180, 180));
    const places = [
      NORTH,
      SOUTH,
      at(0, 180),
      at(12, -179.99),
      ...Array.from({ length: 200 }, somewhere),
    ];
    for (const p of places) expect(mesh.cellAt(p)).toBe(nearestByLooking(p));
    const halfWay = kmApart(mesh, mesh.cellAt(NORTH), mesh.cellAt(SOUTH));
    expect(halfWay / (Math.PI * R)).toBeGreaterThan(0.95);
  });

  it("goes the shortest way between two cells, straight over a pole", () => {
    const pole = mesh.cellAt(NORTH);
    for (let longitude = 0; longitude < 180; longitude += 15) {
      const [a, b] = [mesh.cellAt(at(75, longitude)), mesh.cellAt(at(75, longitude - 180))];
      const seen: number[] = [];
      walkBetween(mesh, a, b, 20, (c) => seen.push(c) > 0);
      expect(seen.some((c) => c === pole || neighboursOf(mesh, pole).includes(c))).toBe(true);
      expect(seen.length).toBeLessThan(kmApart(mesh, a, b) / 20);
    }
  });

  it("knows which way another cell lies: whoever goes that way gets there", () => {
    const rng = createStreams("round")("ways");
    for (let i = 0; i < 200; i++) {
      const [a, b] = [rng.int(0, mesh.cellCount - 1), rng.int(0, mesh.cellCount - 1)];
      const km = kmApart(mesh, a, b);
      // From the far side of a planet every way is about as good as another.
      if (a === b || km > 0.8 * Math.PI * R) continue;
      const { east, south } = wayTo(mesh, a, b);
      const stretch = km / Math.sqrt(east * east + south * south);
      expect(cellAway(mesh, a, east * stretch, south * stretch)).toBe(b);
    }
    const here = mesh.cellAt(at(50, 10));
    expect(wayTo(mesh, here, mesh.cellAt(at(50, 40))).east).toBeGreaterThan(100);
    expect(wayTo(mesh, here, mesh.cellAt(at(20, 10))).south).toBeGreaterThan(100);
  });

  it("calls a large sea open ocean, and a small one not", () => {
    const north = cells.filter((c) => mesh.spaceZ[c]! > 0.8 * R);
    const pond = mesh.cellAt(SOUTH);
    const isSea = new Uint8Array(mesh.cellCount);
    for (const c of [...north, pond]) isSea[c] = 1;
    const open = openOcean(mesh, isSea);
    expect(cells.filter((c) => open[c] === 1)).toEqual(north);
  });

  it("comes back the same from its sites alone, and with its methods from its data", () => {
    const data = meshToData(mesh);
    expect(meshToData(roundMeshOf(mesh))).toEqual(data);
    const back = meshFromData(structuredClone(data));
    expect(back.distance(3, 2000)).toBe(mesh.distance(3, 2000));
  });
});
