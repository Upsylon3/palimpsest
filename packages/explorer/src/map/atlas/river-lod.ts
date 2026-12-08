/** What the river level of detail needs to know about a river. */
export interface RiverLodInfo {
  /** m³/s at the river's end. */
  discharge: number;
  /** Index of the river this one joins, or -1. A river's id is always above the one it joins. */
  joins: number;
  /** Under about three cells long and ending in the sea. */
  shortCoastal: boolean;
  /** Ends in the sea: only these are thinned by the comb rule. */
  endsInSea: boolean;
  /** Where the river ends, km. */
  mouthX: number;
  mouthY: number;
}

/** Two mouths closer than this (px) at a level are a comb: only the stronger is drawn. */
export const MOUTH_SPACING_PX = 10;

/**
 * Share of the rivers (the strongest ones) drawn at the level `maxLevel - k`: 1 at the most
 * zoomed level, then 0.55, falling by a factor of 0.72 per level. The atlas thins the dense
 * combs of short rivers on wet flanks this way, and the fit level shows only the major rivers.
 */
const SECOND_SHARE = 0.55;
const SHARE_DECAY = 0.72;

export function riverShareAt(level: number, maxLevel: number): number {
  const k = maxLevel - level;
  if (k <= 0) return 1;
  return Math.max(0, Math.min(1, SECOND_SHARE * SHARE_DECAY ** (k - 1)));
}

/**
 * The first tile level (0 = coarsest) at which each river is drawn; it is drawn at every level
 * from there on, so the set only grows with zoom. A river is a candidate at level z when its
 * discharge is at least the quantile of all discharges that leaves the strongest `riverShareAt(z)`
 * of the rivers; short coastal rivers wait for the two most zoomed levels; a tributary waits for
 * the river it joins. Candidates that end in the sea are then thinned level by level, coarse to
 * fine, so that no mouth lies within `spacingPx` device px (at `pxPerKm(z)`) of the mouth of a
 * river already drawn: rivers drawn at a coarser level keep their place, then the rest are taken
 * by descending discharge at the end, ties to the lower id.
 */
export function riverMinLevels(
  rivers: readonly RiverLodInfo[],
  maxLevel: number,
  pxPerKm: (level: number) => number,
  spacingPx = MOUTH_SPACING_PX,
): Uint8Array {
  const n = rivers.length;
  const out = new Uint8Array(n).fill(maxLevel);
  if (n === 0) return out;
  const sorted = Float64Array.from(rivers, (r) => r.discharge).sort();
  const order = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => rivers[b]!.discharge - rivers[a]!.discharge || a - b,
  );
  const drawn = new Uint8Array(n);
  const firstTwo = Math.max(0, maxLevel - 1);
  for (let z = 0; z <= maxLevel; z++) {
    const keep = Math.ceil(riverShareAt(z, maxLevel) * n);
    const threshold = keep >= n ? -Infinity : sorted[n - keep]!;
    const spacing = spacingPx / pxPerKm(z);
    // A grid of the mouths drawn so far, cells of the spacing's size.
    const grid = new Map<string, number[]>();
    const cellOf = (v: number): number => Math.floor(v / spacing);
    const add = (i: number): void => {
      const key = `${cellOf(rivers[i]!.mouthX)},${cellOf(rivers[i]!.mouthY)}`;
      const list = grid.get(key);
      if (list === undefined) grid.set(key, [i]);
      else list.push(i);
    };
    const crowded = (i: number): boolean => {
      const r = rivers[i]!;
      const cx = cellOf(r.mouthX);
      const cy = cellOf(r.mouthY);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          for (const j of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
            const o = rivers[j]!;
            if (Math.hypot(o.mouthX - r.mouthX, o.mouthY - r.mouthY) < spacing) return true;
          }
        }
      }
      return false;
    };
    for (let i = 0; i < n; i++) if (drawn[i] === 1 && rivers[i]!.endsInSea) add(i);
    for (const i of order) {
      if (drawn[i] === 1) continue;
      const r = rivers[i]!;
      if (r.discharge < threshold) continue;
      if (r.shortCoastal && z < firstTwo) continue;
      if (r.joins >= 0 && drawn[r.joins] !== 1) continue;
      if (r.endsInSea) {
        if (crowded(i)) continue;
        add(i);
      }
      drawn[i] = 1;
      out[i] = z;
    }
  }
  return out;
}
