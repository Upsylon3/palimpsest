import { arcKm } from "../geometry/arc";
import type { Place } from "../geometry/place";
import { dcos, dsin } from "../math/dmath";

/**
 * A part of a planet laid out flat. Every place lies as far from the middle, and in the same
 * direction, as on the planet; towards the rim shapes grow a little wide.
 */
export interface Frame {
  /** What lies in the middle. North is up there. */
  middle: Place;
  /** km. */
  width: number;
  height: number;
}

/** Lays places out in a frame. The last one put down lies at `x` and `y`, `km` from the middle. */
export class Flattener {
  x = 0;
  y = 0;
  km = 0;
  private readonly east: Place;
  private readonly north: Place;

  constructor(
    private readonly frame: Frame,
    private readonly radius: number,
  ) {
    ({ east: this.east, north: this.north } = waysFrom(frame.middle, radius));
  }

  put(x: number, y: number, z: number): void {
    const { middle, width, height } = this.frame;
    const dx = x - middle.x;
    const dy = y - middle.y;
    const dz = z - middle.z;
    const east = dx * this.east.x + dy * this.east.y;
    const north = dx * this.north.x + dy * this.north.y + dz * this.north.z;
    this.km = arcKm(Math.sqrt(dx * dx + dy * dy + dz * dz), this.radius);
    // The way over the ground is longer than its shadow on the plane of the map.
    const stretch = this.km / (Math.sqrt(east * east + north * north) || 1);
    this.x = width / 2 + stretch * east;
    this.y = height / 2 - stretch * north;
  }

  /** Whether that place lies in the frame, or at most so many km beyond its rim. */
  isInside(beyond = 0): boolean {
    const { width, height } = this.frame;
    return (
      this.x >= -beyond &&
      this.x <= width + beyond &&
      this.y >= -beyond &&
      this.y <= height + beyond
    );
  }
}

/** One km east and one km north of a place, seen from there. On a pole as on the meridian of 0. */
function waysFrom({ x, y, z }: Place, radius: number): { east: Place; north: Place } {
  const out = Math.sqrt(x * x + y * y);
  const east = out > 0 ? { x: -y / out, y: x / out, z: 0 } : { x: 0, y: 1, z: 0 };
  const north = {
    x: (-z * east.y) / radius,
    y: (z * east.x) / radius,
    z: (x * east.y - y * east.x) / radius,
  };
  return { east, north };
}

/** Where a place lies on a sheet, km from its upper left corner. */
export function onSheet(frame: Frame, radius: number, p: Place): { x: number; y: number } {
  const flat = new Flattener(frame, radius);
  flat.put(p.x, p.y, p.z);
  return { x: flat.x, y: flat.y };
}

/** The place on the planet that lies there on a sheet. */
export function offSheet(
  { middle, width, height }: Frame,
  radius: number,
  at: { x: number; y: number },
): Place {
  const { east, north } = waysFrom(middle, radius);
  const e = at.x - width / 2;
  const n = height / 2 - at.y;
  const km = Math.sqrt(e * e + n * n);
  const near = dcos(km / radius);
  const far = (radius * dsin(km / radius)) / (km || 1);
  return {
    x: near * middle.x + far * (e * east.x + n * north.x),
    y: near * middle.y + far * (e * east.y + n * north.y),
    z: near * middle.z + far * n * north.z,
  };
}
