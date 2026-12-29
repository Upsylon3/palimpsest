import { expect } from "vitest";
import { meshFromData } from "../../src/geometry/flat-mesh";
import { MAX_SEA_LINK_KM } from "../../src/provinces/provinces";
import type { FlatWorld } from "../../src/world/types";

function rowOf(start: Int32Array, list: Int32Array, p: number): number[] {
  return Array.from(list.subarray(start[p]!, start[p + 1]!));
}

/** Checks the structure every ProvinceMap must have, whatever the world. */
export function checkProvinces(world: FlatWorld): void {
  const g = world.geography;
  const mesh = meshFromData(g.mesh);
  const pm = world.provinces;
  const total = pm.provinces.length;
  const seenLandmass = new Set<number>();

  for (let c = 0; c < mesh.cellCount; c++) {
    if (g.isLand[c] === 1) expect(pm.provinceOf[c]!).toBeGreaterThanOrEqual(0);
    else expect(pm.provinceOf[c]).toBe(-1);
  }
  pm.provinces.forEach((p, i) => {
    expect(p.id).toBe(i);
    expect(p.cells.length).toBeGreaterThan(0);
    expect(p.cells).toContain(p.seat);
    for (let k = 0; k < p.cells.length; k++) {
      if (k > 0) expect(p.cells[k]!).toBeGreaterThan(p.cells[k - 1]!);
      expect(pm.provinceOf[p.cells[k]!]).toBe(i);
      expect(g.landmassOf[p.cells[k]!]).toBe(p.landmass);
    }
    if (i > 0) expect(p.seat).toBeGreaterThan(pm.provinces[i - 1]!.seat);
    seenLandmass.add(p.landmass);
    // Contiguity: BFS inside the province reaches every cell.
    const seen = new Set<number>([p.seat]);
    const queue = [p.seat];
    while (queue.length > 0) {
      const c = queue.pop()!;
      for (let k = mesh.neighborStart[c]!; k < mesh.neighborStart[c + 1]!; k++) {
        const nb = mesh.neighborList[k]!;
        if (pm.provinceOf[nb] === i && !seen.has(nb)) {
          seen.add(nb);
          queue.push(nb);
        }
      }
    }
    expect(seen.size).toBe(p.cells.length);
  });
  for (const lm of g.landmasses) if (lm.cellCount > 0) expect(seenLandmass.has(lm.id)).toBe(true);

  const max = MAX_SEA_LINK_KM[world.settings.size];
  for (let p = 0; p < total; p++) {
    const adj = rowOf(pm.adjacencyStart, pm.adjacency, p);
    const sea = rowOf(pm.seaLinkStart, pm.seaLinks, p);
    for (const list of [adj, sea]) {
      expect(list).toEqual([...list].sort((a, b) => a - b));
      expect(new Set(list).size).toBe(list.length);
      expect(list).not.toContain(p);
    }
    adj.forEach((q, k) => {
      const i = pm.adjacencyStart[p]! + k;
      expect(pm.borderKm[i]!).toBeGreaterThan(0);
      const j = rowOf(pm.adjacencyStart, pm.adjacency, q).indexOf(p);
      expect(j).toBeGreaterThanOrEqual(0);
      expect(pm.borderKm[pm.adjacencyStart[q]! + j]).toBe(pm.borderKm[i]);
      expect(pm.provinces[q]!.landmass).toBe(pm.provinces[p]!.landmass);
    });
    sea.forEach((q, k) => {
      const i = pm.seaLinkStart[p]! + k;
      expect(pm.seaKm[i]!).toBeGreaterThan(0);
      expect(pm.seaKm[i]!).toBeLessThanOrEqual(max);
      expect(pm.provinces[p]!.coastal).toBe(true);
      const j = rowOf(pm.seaLinkStart, pm.seaLinks, q).indexOf(p);
      expect(j).toBeGreaterThanOrEqual(0);
      expect(pm.seaKm[pm.seaLinkStart[q]! + j]).toBe(pm.seaKm[i]);
    });
  }
}
