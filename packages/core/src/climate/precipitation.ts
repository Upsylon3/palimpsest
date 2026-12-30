import { createMapNoise } from "../geometry/map-noise";
import type { FlatMesh, Mesh } from "../geometry/mesh";
import { meanCellKm2, wayTo } from "../geometry/place";
import { dexp } from "../math/dmath";
import type { Prng } from "../rng/prng";
import {
  MM_PER_UNIT_PER_KM,
  OROGRAPHIC_RATE,
  RECHARGE_LENGTH,
  prevailingWind,
  seaCapacity,
} from "./air";
import { rainOverPlanet } from "./planet-rain";
import { smooth } from "./smooth";

/** Base rain rate over land: share of the moisture rained out per km. With recycling, about 65% of the coastal rainfall is left 1000 km inland. */
const BASE_RATE = 0.0006;
/** Largest share of the rain that returns to the air over land (evapotranspiration). */
const RECYCLING_MAX = 0.5;
/**
 * Distance over which rain is smoothed where cells are as wide as the mean, km. On a planet that is
 * about 31 km on land, where they are narrow, and 277 km on the open sea.
 */
const SMOOTHING_DISTANCE = 50;
/** Relative amplitude of the multiplicative noise. */
const NOISE_AMPLITUDE = 0.15;
/** Scale of the noise, km per noise unit. */
const NOISE_SCALE = 500;
/** Upper limit of annual precipitation, mm. */
const MAX_PRECIPITATION = 4500;

/**
 * The wind bands follow a latitude shifted by up to this many degrees (times a noise of scale
 * FRONT_SCALE km), so the lines where the band winds meet or part meander instead of running
 * straight across the map.
 */
const FRONT_WANDER = 3;
const FRONT_SCALE = 1200;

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
  /** The latitude that the wind of each cell goes by. */
  const windLatitude = new Float64Array(n);
  const fronts = createMapNoise(mesh, rng.fork("fronts"));
  for (let c = 0; c < n; c++) {
    windLatitude[c] = latitude[c]! + FRONT_WANDER * fronts.at(c, FRONT_SCALE, 3);
  }
  const rain =
    mesh.kind === "flat"
      ? rainOverMap(mesh, elevation, windLatitude, temperature)
      : rainOverPlanet(mesh, elevation, windLatitude, temperature);
  smooth(mesh, rain, SMOOTHING_DISTANCE, Math.sqrt(meanCellKm2(mesh)));

  const noise = createMapNoise(mesh, rng.fork("precip"));
  const out = new Float32Array(n);
  for (let c = 0; c < n; c++) {
    const f = 1 + NOISE_AMPLITUDE * noise.at(c, NOISE_SCALE, 4);
    out[c] = Math.min(MAX_PRECIPITATION, Math.max(0, rain[c]! * f * share));
  }
  return out;
}

/** Rain in mm a year over a flat map, where the wind blows from edge to edge. */
function rainOverMap(
  mesh: FlatMesh,
  elevation: Float32Array,
  windLatitude: Float64Array,
  temperature: Float32Array,
): Float64Array {
  const n = mesh.cellCount;
  const { x, y, area, neighborStart, neighborList } = mesh;
  const wx = new Float64Array(n);
  const wy = new Float64Array(n);
  const key = new Float64Array(n);
  const order = new Uint32Array(n);
  for (let c = 0; c < n; c++) {
    const w = prevailingWind(windLatitude[c]!);
    wx[c] = w.x;
    wy[c] = w.y;
    key[c] = x[c]! * w.x + y[c]! * w.y;
    order[c] = c;
  }
  order.sort((a, b) => key[a]! - key[b]! || a - b);

  const moisture = new Float64Array(n); // outgoing moisture, latest value
  const done = new Uint8Array(n);
  const rain = new Float64Array(n); // mm, from the last sweep

  // The first sweep reads only upwind cells already done; the second reads every neighbour's
  // value from the first, so it never looks at `done`.
  for (let sweep = 0; sweep < 2; sweep++) {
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
        const { east, south } = wayTo(mesh, m, c);
        const dist = Math.sqrt(east * east + south * south);
        const w = (east * wx[c]! + south * wy[c]!) / dist;
        if (!(w > 0)) continue;
        weightSum += w;
        moistureSum += w * moisture[m]!;
        riseSum += (w * (h - Math.max(0, elevation[m]!))) / dist;
      }
      const capacity = seaCapacity(temperature[c]!);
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
  return rain;
}

/** Share of the rain that evaporates again and stays in the air: 0 when frozen, 0.5 from 20 °C. */
function recycling(t: number): number {
  return RECYCLING_MAX * Math.max(0, Math.min(1, (t + 5) / 25));
}

function rainOut(incoming: number, rate: number, len: number): number {
  return ((incoming * (1 - dexp(-rate * len))) / len) * MM_PER_UNIT_PER_KM;
}
