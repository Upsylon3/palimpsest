/**
 * Chaikin corner cutting on a polyline of `stride` numbers per vertex (x, y, then any values to
 * interpolate along, such as a river's width). Each segment contributes the points a quarter
 * and three quarters along it. A closed line doubles its vertex count per iteration; an open
 * line keeps its two endpoints.
 */
export function chaikinStride(
  data: Float64Array,
  stride: number,
  iterations: number,
  closed: boolean,
): Float64Array {
  let cur = data;
  for (let it = 0; it < iterations; it++) {
    const n = cur.length / stride;
    if (n < 3 && (closed ? n < 2 : true)) return cur === data ? data.slice() : cur;
    const out: number[] = [];
    const cut = (i: number, j: number, t: number): void => {
      for (let k = 0; k < stride; k++)
        out.push(cur[i * stride + k]! * (1 - t) + cur[j * stride + k]! * t);
    };
    if (closed) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        cut(i, j, 0.25);
        cut(i, j, 0.75);
      }
    } else {
      cut(0, 0, 0);
      for (let i = 0; i < n - 1; i++) {
        if (i > 0) cut(i, i + 1, 0.25);
        if (i < n - 2) cut(i, i + 1, 0.75);
      }
      cut(n - 1, n - 1, 0);
    }
    cur = Float64Array.from(out);
  }
  return cur === data ? data.slice() : cur;
}

/** Chaikin smoothing of x0,y0,x1,y1,… points. */
export function chaikin(points: Float64Array, iterations: number, closed: boolean): Float64Array {
  return chaikinStride(points, 2, iterations, closed);
}
