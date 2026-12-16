/**
 * Deterministic replacements for the transcendental functions of `Math`.
 *
 * Why this module exists: the ECMAScript specification leaves the results of
 * `Math.sin`, `Math.exp`, `Math.log`, `Math.pow` and friends implementation
 * approximated, so two browsers can return values that differ in the last
 * bits. A world generated from a seed must be bit-identical in every browser,
 * so `packages/core` never calls them (ESLint enforces it) and uses these
 * functions instead. They are built only from `+ - * / %`, `Math.floor`,
 * `Math.round`, `Math.trunc`, `Math.abs`, `Object.is` and typed-array bit
 * access, which every engine evaluates identically (IEEE 754 basic
 * operations are correctly rounded).
 *
 * Accuracy contract:
 * - `dexp`, `dlog`, `datan2`: about 1e-15 relative (absolute for `datan2`)
 *   over the whole double range.
 * - `dpow`: about 1e-12 relative for results of moderate magnitude (the error
 *   of `dexp(e * dlog(b))` grows with |e * ln b|); exact for small integers.
 *   Integer exponents go by repeated squaring, whose error grows with the
 *   exponent: keep |e| below about 1e4 (dpow(1.0001, 1e6) is off by 2e-11).
 * - `dsin`, `dcos`: about 1e-15 absolute for |x| <= 1e6. Larger inputs lose
 *   accuracy and are never used by the generator.
 *
 * Special values follow `Math.*` (NaN propagation, signed zeros, infinities).
 */

export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;

const HALF_PI = 1.5707963267948966;
const TWO_OVER_PI = 0.6366197723675814;
const INV_LN2 = 1.4426950408889634;
// ln 2 split in two so that k * LN2_HI is exact for |k| < 2^20.
const LN2_HI = 6.9314718036912382e-1;
const LN2_LO = 1.9082149292705877e-10;
// pi / 2 split in three 33-bit parts (Cody-Waite) plus a tail.
const PIO2_1 = 1.5707963267341256;
const PIO2_2 = 6.077100506303966e-11;
const PIO2_3 = 2.0222662487111665e-21;
const PIO2_3T = 8.4784276603689e-32;
const SQRT2 = 1.4142135623730951;
const SQRT3 = 1.7320508075688772;
const TAN_PI_12 = 0.2679491924311227;
const PI_6 = 0.5235987755982988;
const TWO_POW_54 = 18014398509481984;

const bits = new DataView(new ArrayBuffer(8));

/** Exact 2^k for integer k in [-1022, 1023], built from the exponent bits. */
function pow2(k: number): number {
  bits.setUint32(0, (k + 1023) << 20);
  bits.setUint32(4, 0);
  return bits.getFloat64(0);
}

/** Taylor coefficients 1/n! for n = 0..N, computed once with exact IEEE divisions. */
function inverseFactorials(count: number): number[] {
  const out = [1];
  let f = 1;
  for (let n = 1; n < count; n++) {
    f *= n;
    out.push(1 / f);
  }
  return out;
}

const EXP_COEF = inverseFactorials(14); // degree 13
const FACT_INV = inverseFactorials(24);
// sin r = r * sum SIN_COEF[i] * (r^2)^i, cos r = sum COS_COEF[i] * (r^2)^i
const SIN_COEF: number[] = [];
for (let i = 0; i <= 11; i++) SIN_COEF.push((i % 2 === 0 ? 1 : -1) * FACT_INV[2 * i + 1]!);
const COS_COEF: number[] = [];
for (let i = 0; i <= 11; i++) COS_COEF.push((i % 2 === 0 ? 1 : -1) * FACT_INV[2 * i]!);
// atan t = t * sum ATAN_COEF[i] * (t^2)^i
const ATAN_COEF: number[] = [];
for (let i = 0; i <= 17; i++) ATAN_COEF.push((i % 2 === 0 ? 1 : -1) / (2 * i + 1));

/** e^x. */
export function dexp(x: number): number {
  if (x !== x) return NaN;
  if (x > 710) return Infinity;
  if (x < -746) return 0;
  const k = Math.round(x * INV_LN2);
  const r = x - k * LN2_HI - k * LN2_LO;
  let p = EXP_COEF[13]!;
  for (let i = 12; i >= 0; i--) p = p * r + EXP_COEF[i]!;
  // Scale by 2^k in two exact steps so neither factor overflows or underflows.
  const k1 = Math.trunc(k / 2);
  return p * pow2(k1) * pow2(k - k1);
}

/** Natural logarithm. */
export function dlog(x: number): number {
  if (x !== x || x < 0) return NaN;
  if (x === 0) return -Infinity;
  if (x === Infinity) return Infinity;
  let e = 0;
  if (x < 2.2250738585072014e-308) {
    x *= TWO_POW_54; // subnormal: scale up exactly
    e = -54;
  }
  bits.setFloat64(0, x);
  const hi = bits.getUint32(0);
  e += ((hi >>> 20) & 0x7ff) - 1023;
  bits.setUint32(0, (hi & 0xfffff) | 0x3ff00000);
  let m = bits.getFloat64(0); // mantissa in [1, 2)
  if (m > SQRT2) {
    m *= 0.5;
    e += 1;
  }
  const s = (m - 1) / (m + 1);
  const s2 = s * s;
  // 2 * atanh(s) = 2 * (s + s^3/3 + ... + s^21/21)
  let p = 1 / 21;
  for (let d = 19; d >= 1; d -= 2) p = p * s2 + 1 / d;
  return 2 * s * p + e * LN2_LO + e * LN2_HI;
}

function sinPoly(r: number): number {
  const r2 = r * r;
  let p = SIN_COEF[11]!;
  for (let i = 10; i >= 0; i--) p = p * r2 + SIN_COEF[i]!;
  return r * p;
}

function cosPoly(r: number): number {
  const r2 = r * r;
  let p = COS_COEF[11]!;
  for (let i = 10; i >= 0; i--) p = p * r2 + COS_COEF[i]!;
  return p;
}

/** Reduces x to r in about [-pi/4, pi/4] and returns the quadrant (0..3) in `quadrant`. */
let quadrant = 0;
function reduce(x: number): number {
  const n = Math.round(x * TWO_OVER_PI);
  let r = x - n * PIO2_1;
  r -= n * PIO2_2;
  r -= n * PIO2_3;
  r -= n * PIO2_3T;
  quadrant = n - 4 * Math.floor(n / 4);
  return r;
}

/** Sine, accurate for |x| <= 1e6. */
export function dsin(x: number): number {
  if (x === 0) return x;
  if (x !== x || x === Infinity || x === -Infinity) return NaN;
  const r = reduce(x);
  switch (quadrant) {
    case 0:
      return sinPoly(r);
    case 1:
      return cosPoly(r);
    case 2:
      return -sinPoly(r);
    default:
      return -cosPoly(r);
  }
}

/** Cosine, accurate for |x| <= 1e6. */
export function dcos(x: number): number {
  if (x !== x || x === Infinity || x === -Infinity) return NaN;
  const r = reduce(x);
  switch (quadrant) {
    case 0:
      return cosPoly(r);
    case 1:
      return -sinPoly(r);
    case 2:
      return -cosPoly(r);
    default:
      return sinPoly(r);
  }
}

/** Arctangent for t >= 0 (including Infinity). */
function atanPositive(t: number): number {
  if (t > 1) return HALF_PI - atanPositive(1 / t);
  let shift = 0;
  if (t > TAN_PI_12) {
    t = (SQRT3 * t - 1) / (SQRT3 + t);
    shift = PI_6;
  }
  const t2 = t * t;
  let p = ATAN_COEF[17]!;
  for (let i = 16; i >= 0; i--) p = p * t2 + ATAN_COEF[i]!;
  return shift + t * p;
}

/** Angle of the point (x, y) from the positive x axis, in [-pi, pi]. */
export function datan2(y: number, x: number): number {
  if (y !== y || x !== x) return NaN;
  const yNeg = y < 0 || Object.is(y, -0);
  if (y === 0) {
    if (x > 0 || Object.is(x, 0)) return y;
    return yNeg ? -PI : PI;
  }
  if (x === 0) return y > 0 ? HALF_PI : -HALF_PI;
  const yInf = y === Infinity || y === -Infinity;
  const xInf = x === Infinity || x === -Infinity;
  let a: number;
  if (yInf && xInf) a = x > 0 ? PI / 4 : (3 * PI) / 4;
  else if (yInf) a = HALF_PI;
  else if (xInf) a = x > 0 ? 0 : PI;
  else {
    a = atanPositive(Math.abs(y) / Math.abs(x));
    if (x < 0) a = PI - a;
  }
  return yNeg ? -a : a;
}

/** base^exponent. Integer exponents use repeated squaring, others exp(e * ln b). */
export function dpow(base: number, exponent: number): number {
  if (exponent === 0) return 1;
  if (base !== base || exponent !== exponent) return NaN;
  const isInteger =
    Math.floor(exponent) === exponent && exponent !== Infinity && exponent !== -Infinity;
  const isOdd = isInteger && exponent % 2 !== 0;
  const mag = Math.abs(base);
  if (exponent === Infinity || exponent === -Infinity) {
    if (mag === 1) return NaN;
    return mag > 1 === exponent > 0 ? Infinity : 0;
  }
  if (base === Infinity) return exponent > 0 ? Infinity : 0;
  if (base === -Infinity) {
    if (isOdd) return exponent > 0 ? -Infinity : -0;
    return exponent > 0 ? Infinity : 0;
  }
  if (base === 0) {
    if (isOdd) return exponent > 0 ? base : 1 / base;
    return exponent > 0 ? 0 : Infinity;
  }
  if (!isInteger) return base < 0 ? NaN : dexp(exponent * dlog(base));
  let n = Math.abs(exponent);
  let result = 1;
  let square = mag;
  while (n >= 1) {
    if (n % 2 !== 0) result *= square;
    n = Math.floor(n / 2);
    if (n >= 1) square *= square;
  }
  if (exponent < 0) {
    // 1 / overflowed power would wrongly give 0 where the true result is subnormal.
    result = result === Infinity ? dexp(exponent * dlog(mag)) : 1 / result;
  }
  return base < 0 && isOdd ? -result : result;
}
