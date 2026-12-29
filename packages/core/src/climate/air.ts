/**
 * What air does over a map and over a planet alike. Moisture is carried by the wind in arbitrary
 * "moisture units": 1 unit is the capacity of air over a 15 °C sea. Every rate is per km of travel,
 * so the result does not depend on the mesh spacing.
 */
import { dcos, dexp, dsin } from "../math/dmath";

/** Sea capacity grows by this factor per °C (about 7 % per °C, as in Clausius-Clapeyron). */
const CAPACITY_PER_DEGREE = 0.07;
/** Reference temperature at which the sea capacity is 1 unit, °C. */
const CAPACITY_REFERENCE = 15;
/** Distance over which air over the sea relaxes towards capacity (e-folding), km. */
export const RECHARGE_LENGTH = 250;
/** Extra rain rate per m of height gained per km of travel, per km. */
export const OROGRAPHIC_RATE = 0.0002;
/** Millimetres of annual rain per moisture unit rained out per km of travel. */
export const MM_PER_UNIT_PER_KM = 1.5e6;

/** Half-width of the zone around 30° and 60° where the wind turns from one band to the next, degrees. */
const BLEND_HALF_WIDTH = 4;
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

/** Moisture of air that has long been over a sea of this temperature. */
export const seaCapacity = (celsius: number): number =>
  dexp(CAPACITY_PER_DEGREE * (celsius - CAPACITY_REFERENCE));
