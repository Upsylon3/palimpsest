let bufA: Float64Array = new Float64Array(1024);
let bufB: Float64Array = new Float64Array(1024);

function grow(b: Float64Array, need: number): Float64Array {
  if (b.length >= need) return b;
  const bigger = new Float64Array(Math.max(need, b.length * 2));
  bigger.set(b);
  return bigger;
}

/**
 * Sutherland-Hodgman clip of a closed polygon (x0,y0,x1,y1,…) to a rectangle. The orientation
 * is kept. A polygon that is cut can gain edges along the rectangle, which is harmless for a
 * fill; a stroke must be kept clear of the area that matters by a wide enough margin.
 */
export function clipPolygon(
  points: Float64Array,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): Float64Array {
  let src = points;
  let srcLen = points.length;
  // Four passes: left, right, top, bottom. Intermediate results alternate between two buffers.
  for (let side = 0; side < 4; side++) {
    if (srcLen === 0) break;
    const dst =
      src === bufA ? (bufB = grow(bufB, srcLen * 2 + 16)) : (bufA = grow(bufA, srcLen * 2 + 16));
    let n = 0;
    const count = srcLen / 2;
    let px = src[srcLen - 2]!;
    let py = src[srcLen - 1]!;
    for (let i = 0; i < count; i++) {
      const cx = src[2 * i]!;
      const cy = src[2 * i + 1]!;
      let pIn: boolean;
      let cIn: boolean;
      let t = 0;
      switch (side) {
        case 0:
          pIn = px >= minX;
          cIn = cx >= minX;
          if (pIn !== cIn) t = (minX - px) / (cx - px);
          break;
        case 1:
          pIn = px <= maxX;
          cIn = cx <= maxX;
          if (pIn !== cIn) t = (maxX - px) / (cx - px);
          break;
        case 2:
          pIn = py >= minY;
          cIn = cy >= minY;
          if (pIn !== cIn) t = (minY - py) / (cy - py);
          break;
        default:
          pIn = py <= maxY;
          cIn = cy <= maxY;
          if (pIn !== cIn) t = (maxY - py) / (cy - py);
          break;
      }
      if (pIn !== cIn) {
        // The crossing, with the clipped coordinate set exactly.
        let ix = px + (cx - px) * t;
        let iy = py + (cy - py) * t;
        if (side === 0) ix = minX;
        else if (side === 1) ix = maxX;
        else if (side === 2) iy = minY;
        else iy = maxY;
        dst[n++] = ix;
        dst[n++] = iy;
      }
      if (cIn) {
        dst[n++] = cx;
        dst[n++] = cy;
      }
      px = cx;
      py = cy;
    }
    src = dst;
    srcLen = n;
  }
  if (src === points) return points;
  return src.slice(0, srcLen);
}
