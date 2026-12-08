/** What the river level of detail needs to know about a river. */
export interface RiverLodInfo {
  /** m³/s at the river's end. */
  discharge: number;
  /** Index of the river this one joins, or -1. A river's id is always above the one it joins. */
  joins: number;
  /** Under about three cells long and ending in the sea. */
  shortCoastal: boolean;
}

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
 * from there on, so the set only grows with zoom. A river is drawn at level z when its discharge
 * is at least the quantile of all discharges that leaves the strongest `riverShareAt(z)` of the
 * rivers; short coastal rivers wait for the two most zoomed levels; a tributary waits for the
 * river it joins.
 */
export function riverMinLevels(rivers: readonly RiverLodInfo[], maxLevel: number): Uint8Array {
  const n = rivers.length;
  const out = new Uint8Array(n);
  if (n === 0) return out;
  const sorted = Float64Array.from(rivers, (r) => r.discharge).sort();
  // threshold[z]: the discharge a river needs at level z.
  const threshold = new Float64Array(maxLevel + 1);
  for (let z = 0; z <= maxLevel; z++) {
    const share = riverShareAt(z, maxLevel);
    const keep = Math.ceil(share * n);
    threshold[z] = keep >= n ? -Infinity : sorted[n - keep]!;
  }
  const firstTwo = Math.max(0, maxLevel - 1);
  for (let i = 0; i < n; i++) {
    const r = rivers[i]!;
    let level = maxLevel;
    for (let z = 0; z <= maxLevel; z++) {
      if (r.discharge >= threshold[z]!) {
        level = z;
        break;
      }
    }
    if (r.shortCoastal) level = Math.max(level, firstTwo);
    if (r.joins >= 0 && r.joins < i) level = Math.max(level, out[r.joins]!);
    out[i] = level;
  }
  return out;
}
