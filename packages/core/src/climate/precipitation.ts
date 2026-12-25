import type { Mesh } from "../geometry/mesh";
import { dcos, dexp, dsin } from "../math/dmath";
import { fbm } from "../noise/fbm";
import { createNoise2D } from "../noise/gradient-noise";
import type { Prng } from "../rng/prng";

/**
 * Moisture is carried by the wind in arbitrary "moisture units": 1 unit is the
 * capacity of air over a 15 °C sea. Every rate below is per km of travel, so the
 * result does not depend on the mesh spacing.
 */

/** Sea capacity grows by this factor per °C (about 7 % per °C, as in Clausius-Clapeyron). */
const CAPACITY_PER_DEGREE = 0.07;
/** Reference temperature at which the sea capacity is 1 unit, °C. */
const CAPACITY_REFERENCE = 15;
/** Distance over which air over the sea relaxes towards capacity (e-folding), km. */
const RECHARGE_LENGTH = 250;
/** Base rain rate over land: share of the moisture rained out per km. With recycling, about 65% of the coastal rainfall is left 1000 km inland. */
const BASE_RATE = 0.0006;
/** Extra rain rate per m of height gained per km of travel, per km. */
const OROGRAPHIC_RATE = 0.0002;
/** Millimetres of annual rain per moisture unit rained out per km of travel. */
const MM_PER_UNIT_PER_KM = 1.5e6;
/** Largest share of the rain that returns to the air over land (evapotranspiration). */
const RECYCLING_MAX = 0.5;
/** Distance over which rain is smoothed, km. */
const SMOOTHING_DISTANCE = 50;
/** Relative amplitude of the multiplicative noise. */
const NOISE_AMPLITUDE = 0.15;
/** Scale of the noise, km per noise unit. */
const NOISE_SCALE = 500;
/** Upper limit of annual precipitation, mm. */
const MAX_PRECIPITATION = 4500;

/** Half-width of the zone around 30° and 60° where the wind turns from one band to the next, degrees. */
const BLEND_HALF_WIDTH = 4;
/**
 * The wind bands follow a latitude shifted by up to this many degrees (times a noise of scale
 * FRONT_SCALE km), so the lines where the band winds meet or part meander instead of running
 * straight across the map.
 */
const FRONT_WANDER = 3;
const FRONT_SCALE = 1200;
const PI = 3.141592653589793;

/**
 * Unit vector of the prevailing wind at a latitude, in map coordinates (x east,
 * y south). Easterly trades below 30°, westerlies from 30° to 60°, polar
 * easterlies above; the y component flips in the southern hemisphere.
 *
 * Around each boundary (within 4°) the direction turns smoothly: the band
 * vector is rotated through half a turn, linearly in latitude. The two band
 * vectors are exact opposites, so blending the vectors themselves would pass
 * through zero and flip the direction at one point; rotating keeps it continuous.
 */
export function prevailingWind(latitudeDeg: number): { x: number; y: number } {
  const a = Math.abs(latitudeDeg);
  let x = -1;
  let y = 0.3;
  if (a >= 30 + BLEND_HALF_WIDTH && a < 60 - BLEND_HALF_WIDTH) {
    x = 1;
    y = -0.3;
  } else if (a >= 30 - BLEND_HALF_WIDTH && a < 30 + BLEND_HALF_WIDTH) {
    ({ x, y } = turn(-1, 0.3, (a - (30 - BLEND_HALF_WIDTH)) / (2 * BLEND_HALF_WIDTH)));
  } else if (a >= 60 - BLEND_HALF_WIDTH && a < 60 + BLEND_HALF_WIDTH) {
    ({ x, y } = turn(1, -0.3, (a - (60 - BLEND_HALF_WIDTH)) / (2 * BLEND_HALF_WIDTH)));
  }
  const len = Math.sqrt(x * x + y * y);
  return { x: x / len, y: (latitudeDeg < 0 ? -y : y) / len };
}

/** Rotates (x, y) by `t` half turns. */
function turn(x: number, y: number, t: number): { x: number; y: number } {
  const c = dcos(PI * t);
  const s = dsin(PI * t);
  return { x: x * c - y * s, y: x * s + y * c };
}

/**
 * Annual precipitation in mm. Moist air is carried along the prevailing wind:
 * it is recharged over the sea and rains out over land, faster where the ground
 * rises (windward slopes), which leaves rain shadows behind ranges. The wind
 * bands' boundaries meander with a low-frequency noise. `share` of what the air
 * would bring falls, everywhere alike: that is what tells a dry world from a wet one.
 */
export function computePrecipitation(
  mesh: Mesh,
  elevation: Float32Array,
  latitude: Float64Array,
  temperature: Float32Array,
  rng: Prng,
  share = 1,
): Float32Array {
  const n = mesh.cellCount;
  const { x, y, area, neighborStart, neighborList } = mesh;
  const wx = new Float64Array(n);
  const wy = new Float64Array(n);
  const key = new Float64Array(n);
  const fronts = createNoise2D(rng.fork("fronts"));
  for (let c = 0; c < n; c++) {
    const shift = FRONT_WANDER * fbm(fronts, x[c]! / FRONT_SCALE, y[c]! / FRONT_SCALE, 3);
    const w = prevailingWind(latitude[c]! + shift);
    wx[c] = w.x;
    wy[c] = w.y;
    key[c] = x[c]! * w.x + y[c]! * w.y;
  }
  const order = new Uint32Array(n);
  for (let c = 0; c < n; c++) order[c] = c;
  order.sort((a, b) => key[a]! - key[b]! || a - b);

  const moisture = new Float64Array(n); // outgoing moisture, latest value
  const done = new Uint8Array(n);
  const rain = new Float64Array(n); // mm, from the last sweep

  // The first sweep reads only upwind cells already done; the second reads every neighbour's
  // value from the first, so it never looks at `done`.
  for (let sweep = 0; sweep < 2; sweep++) {
    done.fill(0);
    for (let k = 0; k < n; k++) {
      const c = order[k]!;
      const sea = elevation[c]! < 0;
      const len = Math.sqrt(area[c]!);
      const h = Math.max(0, elevation[c]!);
      let weightSum = 0;
      let moistureSum = 0;
      let riseSum = 0;
      for (let i = neighborStart[c]!; i < neighborStart[c + 1]!; i++) {
        const m = neighborList[i]!;
        if (sweep === 0 && done[m] === 0) continue;
        const dx = x[c]! - x[m]!;
        const dy = y[c]! - y[m]!;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const w = (dx * wx[c]! + dy * wy[c]!) / dist;
        if (!(w > 0)) continue;
        weightSum += w;
        moistureSum += w * moisture[m]!;
        riseSum += (w * (h - Math.max(0, elevation[m]!))) / dist;
      }
      const capacity = dexp(CAPACITY_PER_DEGREE * (temperature[c]! - CAPACITY_REFERENCE));
      let incoming: number;
      let rise = 0;
      if (weightSum > 0) {
        incoming = moistureSum / weightSum;
        // The w-weighted mean of the upwind neighbour slopes, m per km (not the slope taken
        // along the wind itself).
        rise = riseSum / weightSum;
      } else {
        incoming = sea ? capacity : 0;
      }
      if (sea) {
        moisture[c] = capacity + (incoming - capacity) * dexp(-len / RECHARGE_LENGTH);
        rain[c] = rainOut(incoming, BASE_RATE, len);
      } else {
        const rate = BASE_RATE + OROGRAPHIC_RATE * Math.max(0, rise);
        const r = incoming * (1 - dexp(-rate * len));
        moisture[c] = incoming - (1 - recycling(temperature[c]!)) * r;
        rain[c] = (r / len) * MM_PER_UNIT_PER_KM;
      }
      done[c] = 1;
    }
  }

  smooth(mesh, rain);

  const noise = createNoise2D(rng.fork("precip"));
  const out = new Float32Array(n);
  for (let c = 0; c < n; c++) {
    const f = 1 + NOISE_AMPLITUDE * fbm(noise, x[c]! / NOISE_SCALE, y[c]! / NOISE_SCALE, 4);
    out[c] = Math.min(MAX_PRECIPITATION, Math.max(0, rain[c]! * f * share));
  }
  return out;
}

/** Share of the rain that evaporates again and stays in the air: 0 when frozen, 0.5 from 20 °C. */
function recycling(t: number): number {
  return RECYCLING_MAX * Math.max(0, Math.min(1, (t + 5) / 25));
}

function rainOut(incoming: number, rate: number, len: number): number {
  return ((incoming * (1 - dexp(-rate * len))) / len) * MM_PER_UNIT_PER_KM;
}

/**
 * Blurs `field` in place with a number of neighbour-averaging passes chosen from the
 * mesh spacing, so the blur always spreads over about the same distance in km.
 */
function smooth(mesh: Mesh, field: Float64Array): void {
  const n = mesh.cellCount;
  const spacing = Math.sqrt((mesh.width * mesh.height) / n);
  const passes = Math.ceil((SMOOTHING_DISTANCE / spacing) * (SMOOTHING_DISTANCE / spacing));
  const { neighborStart, neighborList } = mesh;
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
