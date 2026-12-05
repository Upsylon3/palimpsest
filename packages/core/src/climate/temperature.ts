import type { Mesh } from "../geometry/mesh";

/** Sea-level annual mean temperature at the equator, °C. */
const EQUATOR_TEMPERATURE = 28;
/** Cooling towards the poles, °C per degree of latitude squared. */
const LATITUDE_COOLING = 0.006;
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
    out[c] =
      EQUATOR_TEMPERATURE -
      LATITUDE_COOLING * (lat * lat) -
      (LAPSE_RATE * Math.max(0, elevation[c]!)) / 1000;
  }
  return out;
}
