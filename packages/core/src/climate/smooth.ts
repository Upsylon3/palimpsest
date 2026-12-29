import type { Mesh } from "../geometry/mesh";

/**
 * Blurs `field` in place by averaging it with the neighbours, so often that it spreads over about
 * `km` where the cells are `width` km wide.
 */
export function smooth(mesh: Mesh, field: Float64Array, km: number, width: number): void {
  const { cellCount: n, neighborStart, neighborList } = mesh;
  const passes = Math.ceil((km / width) * (km / width));
  let src: Float64Array = field;
  let dst: Float64Array = new Float64Array(n);
  for (let pass = 0; pass < passes; pass++) {
    for (let c = 0; c < n; c++) {
      const from = neighborStart[c]!;
      const to = neighborStart[c + 1]!;
      if (to === from) {
        dst[c] = src[c]!;
        continue;
      }
      let sum = 0;
      for (let i = from; i < to; i++) sum += src[neighborList[i]!]!;
      dst[c] = 0.5 * src[c]! + (0.5 * sum) / (to - from);
    }
    const t = src;
    src = dst;
    dst = t;
  }
  if (src !== field) field.set(src);
}
