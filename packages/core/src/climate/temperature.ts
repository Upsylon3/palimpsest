import type { Mesh } from "../geometry/mesh";
import { TAU, dsin } from "../math/dmath";

/** Sea-level annual mean temperature at the equator, °C. */
const EQUATOR_TEMPERATURE = 28;
/** Cooling towards the poles, °C per degree of latitude squared. */
const LATITUDE_COOLING = 0.006;
/**
 * On a planet: how much colder the poles are than the equator, °C. With the cube of the sine of the
 * latitude the means of the Earth come out: 22 at 30 degrees, 6 at 50, -12 at 70.
 */
const POLES_COLDER = 48;
/** Lapse rate, °C per 1000 m of height above sea level. */
const LAPSE_RATE = 6.5;

/**
 * Annual mean temperature in °C from latitude and height. Sea cells count as sea
 * level, so they follow the latitude curve only.
 */
export function computeTemperature(
  mesh: Mesh,
  elevation: Float32Array,
  latitude: Float64Array,
): Float32Array {
  const out = new Float32Array(mesh.cellCount);
  for (let c = 0; c < mesh.cellCount; c++) {
    const lat = latitude[c]!;
    const cooling = mesh.kind === "flat" ? LATITUDE_COOLING * (lat * lat) : coolingAt(lat);
    out[c] = EQUATOR_TEMPERATURE - cooling - (LAPSE_RATE * Math.max(0, elevation[c]!)) / 1000;
  }
  return out;
}

function coolingAt(latitude: number): number {
  const north = Math.abs(dsin((latitude * TAU) / 360));
  return POLES_COLDER * north * north * north;
}
