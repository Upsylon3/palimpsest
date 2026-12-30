/** The blur over the boundary relief. Part of the elevation stage (elevation.ts). */
import type { Mesh } from "../geometry/mesh";
import type { ResolvedSettings } from "../world/settings";
import type { Relief } from "./relief";

/** The uplift field is blurred to about this standard deviation, km; on the wide cells of a planet's sea to more. */
const UPLIFT_BLUR_KM = 40;

/** Blur both relief fields in the same passes, to hide the seams (same width at every world size). */
export function blurRelief(mesh: Mesh, s: ResolvedSettings, relief: Relief): Relief {
  const n = mesh.cellCount;
  const { neighborStart, neighborList } = mesh;
  let { uplift, arc } = relief;
  let spare: Float64Array = new Float64Array(n);
  let arcSpare: Float64Array = new Float64Array(n);
  const blurRatio = (2 * UPLIFT_BLUR_KM) / s.spacing;
  const blurPasses = Math.ceil(blurRatio * blurRatio);
  for (let pass = 0; pass < blurPasses; pass++) {
    for (let c = 0; c < n; c++) {
      const from = neighborStart[c]!;
      const to = neighborStart[c + 1]!;
      if (to === from) {
        spare[c] = uplift[c]!;
        arcSpare[c] = arc[c]!;
        continue;
      }
      let sum = 0;
      let arcSum = 0;
      for (let k = from; k < to; k++) {
        sum += uplift[neighborList[k]!]!;
        arcSum += arc[neighborList[k]!]!;
      }
      spare[c] = 0.5 * uplift[c]! + (0.5 * sum) / (to - from);
      arcSpare[c] = 0.5 * arc[c]! + (0.5 * arcSum) / (to - from);
    }
    [uplift, spare] = [spare, uplift];
    [arc, arcSpare] = [arcSpare, arc];
  }
  return { uplift, arc };
}
