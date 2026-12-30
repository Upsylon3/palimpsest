import {
  meshFromData,
  type EntityRef,
  type Place,
  type World,
  type YearState,
} from "@palimpsest/core";
import { ownerOf } from "../state/year-state.js";
import { dotAngle, dotAt, placeOfDot, UNCLAIMED, type FaceLevel } from "./faces.js";
import { northOf, rightOf } from "./globe-camera.js";

/** Where a name may stand on the globe. */
export interface Site {
  /** The middle of the name, on the unit sphere. */
  at: Place;
  /** km: how far that which it names goes on along the row through there, `at` in the middle. */
  width: number;
  /** km from there to its nearest edge. */
  reach: number;
}

/** The places for the name of a land or a water, the best first. */
export interface GroundSites {
  ref: EntityRef;
  sites: Site[];
}

/** A picture of the planet with so many dots along a side is enough for finding places: 40 km each. */
const DOTS = 256;
export const siteLevel = (levels: readonly FaceLevel[]): FaceLevel =>
  levels.find(({ size }) => size <= DOTS) ?? levels.at(-1)!;

/** So many rows above and below the middle of a group may be the one that its name is set in. */
const ROWS = 2;
/** A row goes on over so many dots that are not of the group: a lake, an inlet, somebody's town. */
const GAP = 1;

/** The dots of the planet with what each belongs to, for finding the middle of a land or a realm. */
class Groups {
  /** What every dot belongs to; -1 for nothing. To be filled in before `measure`. */
  readonly of: Int32Array;
  /** How many dots deep inside its group each lies: 1 along the edge. */
  readonly depth: Uint16Array;
  /** The dots of the groups, those along the edges first and the deepest last. */
  private readonly queue: Int32Array;
  private held = 0;
  /** Every dot but the rims. */
  private readonly dots: Int32Array;
  /** The dot itself, and for one of a rim that of the next side which shows the same place. */
  private readonly twin: Int32Array;
  /** Three numbers each, on the unit sphere. */
  private readonly place: Float32Array;

  constructor(
    private readonly level: Pick<FaceLevel, "size" | "rim">,
    private readonly radius: number,
  ) {
    const { size, rim } = level;
    const count = 6 * size * size;
    this.of = new Int32Array(count).fill(-1);
    this.depth = new Uint16Array(count);
    this.queue = new Int32Array(count);
    this.twin = new Int32Array(count);
    this.place = new Float32Array(3 * count);
    const dots: number[] = [];
    const isRim = (i: number): boolean => i < rim || i >= size - rim;
    for (let dot = 0; dot < count; dot++) {
      const { x, y, z } = placeOfDot(level, dot);
      this.place.set([x, y, z], 3 * dot);
      if (isRim(dot % size) || isRim(Math.floor(dot / size) % size)) {
        this.twin[dot] = dotAt(level, { x, y, z });
      } else {
        this.twin[dot] = dot;
        dots.push(dot);
      }
    }
    this.dots = Int32Array.from(dots);
  }

  forEach(visit: (dot: number, at: Place) => void): void {
    for (const dot of this.dots) visit(dot, this.placeOf(dot));
  }

  placeOf(dot: number): Place {
    const { place } = this;
    return { x: place[3 * dot]!, y: place[3 * dot + 1]!, z: place[3 * dot + 2]! };
  }

  dotOf(at: Place): number {
    return dotAt(this.level, at);
  }

  /** Works out how deep all dots lie, going inwards from the edges, straight and slanting by turns. */
  measure(): void {
    const { of, depth, queue, twin } = this;
    const { size } = this.level;
    const straight = [1, -1, size, -size];
    const all = [...straight, size + 1, size - 1, 1 - size, -1 - size];
    depth.fill(0);
    let tail = 0;
    for (const dot of this.dots) {
      const group = of[dot]!;
      if (group < 0) continue;
      for (const step of straight) {
        if (of[twin[dot + step]!] === group) continue;
        depth[dot] = 1;
        queue[tail++] = dot;
        break;
      }
    }
    for (let head = 0; head < tail; head++) {
      const dot = queue[head]!;
      const next = depth[dot]! + 1;
      for (const step of (next & 1) === 0 ? straight : all) {
        const to = twin[dot + step]!;
        if (of[to] !== of[dot] || depth[to] !== 0) continue;
        depth[to] = next;
        queue[tail++] = to;
      }
    }
    this.held = tail;
  }

  /** The deepest dot of each of so many groups, of several that nearest their middle; -1 without any. */
  deepest(count: number): Int32Array {
    const { of, depth, queue, place } = this;
    const best = new Int32Array(count).fill(-1);
    const middle = new Float64Array(3 * count);
    const near = new Float64Array(count).fill(-Infinity);
    for (const isLast of [false, true]) {
      for (let i = this.held - 1; i >= 0; i--) {
        const dot = queue[i]!;
        const group = of[dot]!;
        if (best[group]! < 0) best[group] = dot;
        if (depth[dot]! < depth[best[group]!]!) continue;
        const [a, b] = [3 * dot, 3 * group];
        if (!isLast) {
          for (let k = 0; k < 3; k++) middle[b + k]! += place[a + k]!;
          continue;
        }
        const nearer =
          middle[b]! * place[a]! + middle[b + 1]! * place[a + 1]! + middle[b + 2]! * place[a + 2]!;
        if (nearer <= near[group]!) continue;
        near[group] = nearer;
        best[group] = dot;
      }
    }
    return best;
  }

  /** The group of dots that `keep` holds for, in the order of the queue. */
  *members(group: number, least: number): Generator<number> {
    for (let i = 0; i < this.held; i++) {
      const dot = this.queue[i]!;
      if (this.of[dot] === group && this.depth[dot]! >= least) yield dot;
    }
  }

  /** The row of a group through a place: the site in the middle of it, or at the place itself. */
  row(group: number, at: Place, isFixed = false): Site {
    const step = dotAngle(this.level);
    const east = rightOf({ at, up: northOf(at) });
    const along = (steps: number): Place => {
      const [c, s] = [Math.cos(steps * step), Math.sin(steps * step)];
      return { x: at.x * c + east.x * s, y: at.y * c + east.y * s, z: at.z * c + east.z * s };
    };
    const run = (way: number): number => {
      let last = 0;
      for (let i = 1; i <= last + 1 + GAP; i++)
        if (this.of[this.dotOf(along(way * i))] === group) last = i;
      return last;
    };
    const [west, far] = [run(-1), run(1)];
    const on = isFixed ? at : along((far - west) / 2);
    const dots = isFixed ? 2 * Math.min(west, far) + 1 : west + far + 1;
    const deep = this.depth[this.dotOf(on)]!;
    return { at: on, width: dots * step * this.radius, reach: (deep - 0.5) * step * this.radius };
  }

  /** The widest of the rows about a dot, and of rows as wide the nearest. */
  widest(group: number, dot: number): Site {
    const at = this.placeOf(dot);
    const north = northOf(at);
    let best = this.row(group, at);
    for (let k = 1; k <= ROWS; k++) {
      for (const way of [k, -k]) {
        const t = way * dotAngle(this.level);
        const [c, s] = [Math.cos(t), Math.sin(t)];
        const to = {
          x: at.x * c + north.x * s,
          y: at.y * c + north.y * s,
          z: at.z * c + north.z * s,
        };
        if (this.of[this.dotOf(to)] !== group) continue;
        const row = this.row(group, to);
        if (row.width > best.width * 1.001) best = row;
      }
    }
    return best;
  }
}

/** A wide land or water has places so many km apart, at most this many, not too close to its edge. */
const SITES_APART_KM = 1500;
const MOST_SITES = 24;
const LEAST_DEPTH = 0.3;

/** The places for the names of all lands, seas and lakes of a planet. They are the same in every year. */
export function groundSites(world: World, level: FaceLevel): GroundSites[] {
  const { geography } = world;
  const mesh = meshFromData(geography.mesh);
  if (mesh.kind !== "round") throw new TypeError("a flat map has no globe");
  const { radius } = mesh;
  const { landmasses, landmassOf, waterBodies, waterBodyOf, hydrology } = geography;
  const groups = new Groups(level, radius);
  const cells = new Int32Array(groups.of.length);
  let cell = -1;
  groups.forEach((dot, { x, y, z }) => {
    cell = mesh.cellAt({ x: x * radius, y: y * radius, z: z * radius }, cell);
    cells[dot] = cell;
  });

  const out: GroundSites[] = [];
  const find = (
    kind: "landmass" | "water" | "lake",
    count: number,
    at: (cell: number) => number,
  ): void => {
    groups.forEach((dot) => (groups.of[dot] = at(cells[dot]!)));
    groups.measure();
    groups.deepest(count).forEach((dot, id) => {
      if (dot < 0) return;
      const chosen = [dot];
      // Then ever the one farthest from those chosen, as long as it is far enough.
      const others = [...groups.members(id, Math.max(2, LEAST_DEPTH * groups.depth[dot]!))];
      const near = new Float64Array(others.length).fill(-1);
      while (chosen.length < MOST_SITES) {
        const last = groups.placeOf(chosen.at(-1)!);
        let next = -1;
        others.forEach((other, i) => {
          const { x, y, z } = groups.placeOf(other);
          near[i] = Math.max(near[i]!, x * last.x + y * last.y + z * last.z);
          if (next < 0 || near[i]! < near[next]!) next = i;
        });
        if (next < 0 || near[next]! > Math.cos(SITES_APART_KM / radius)) break;
        chosen.push(others[next]!);
      }
      out.push({ ref: { kind, id }, sites: chosen.map((at) => groups.widest(id, at)) });
    });
  };
  // A lake counts as land for the name of the land around it.
  let land = -1;
  find("landmass", landmasses.length, (c) => {
    if (geography.isLand[c] === 1) land = landmassOf[c]!;
    return geography.isLand[c] === 1 || hydrology.lakeOf[c]! >= 0 ? land : -1;
  });
  find("water", waterBodies.length, (c) => {
    const body = waterBodyOf[c]!;
    return body >= 0 && hydrology.lakeOf[c]! < 0 && waterBodies[body]!.kind !== "lake" ? body : -1;
  });
  find("lake", hydrology.lakes.length, (c) => hydrology.lakeOf[c]!);
  return out;
}

/** While the years go by a name stays where it is until its place has so much less room than the best. */
const KEPT_DEPTH = 0.6;
const KEPT_WIDTH = 0.6;

/** Finds the places for the names of the realms, year by year. */
export class RealmSites {
  private readonly groups: Groups;
  /** The dots on land that belong to a province, and which. */
  private readonly dots: Int32Array;
  private readonly province: Int32Array;
  private best: Int32Array = new Int32Array(0);
  /** What was found for a realm, with the room it had when its place was chosen. */
  private found = new Map<number, Site & { chosen: number }>();
  private before = new Map<number, Site & { chosen: number }>();

  constructor(
    level: FaceLevel,
    radius: number,
    private readonly realms: number,
  ) {
    this.groups = new Groups(level, radius);
    const dots: number[] = [];
    this.groups.forEach((dot) => {
      if (level.shore[dot]! >= 128 && level.province[dot]! < UNCLAIMED) dots.push(dot);
    });
    this.dots = Int32Array.from(dots);
    this.province = this.dots.map((dot) => level.province[dot]!);
  }

  /** Goes to another year. While the years play on, names stay where they were as far as they can. */
  goTo(state: YearState, isPlaying: boolean): void {
    const { groups, dots, province } = this;
    for (let i = 0; i < dots.length; i++) groups.of[dots[i]!] = ownerOf(state, province[i]!);
    groups.measure();
    this.best = groups.deepest(this.realms);
    this.before = isPlaying ? this.found : new Map();
    this.found = new Map();
  }

  /** Whether a realm holds a place. */
  holds(realm: number, at: Place): boolean {
    return this.groups.of[this.groups.dotOf(at)] === realm;
  }

  /** The row of a realm through a place that it holds, with the place in its middle. */
  rowAt(realm: number, at: Place): Site {
    return this.groups.row(realm, at, true);
  }

  /** The place for the name of a realm, or null when it holds hardly a dot. */
  siteOf(realm: number): Site | null {
    const known = this.found.get(realm);
    if (known !== undefined) return known;
    const { groups } = this;
    const best = this.best[realm]!;
    if (best < 0) return null;
    const old = this.before.get(realm);
    let site: (Site & { chosen: number }) | null = null;
    if (old !== undefined && this.holds(realm, old.at)) {
      const row = groups.row(realm, old.at, true);
      const isDeep = groups.depth[groups.dotOf(old.at)]! >= KEPT_DEPTH * groups.depth[best]!;
      if (isDeep && row.width >= KEPT_WIDTH * old.chosen)
        site = { ...row, chosen: Math.max(row.width, old.chosen) };
    }
    if (site === null) {
      const widest = groups.widest(realm, best);
      site = { ...widest, chosen: widest.width };
    }
    this.found.set(realm, site);
    return site;
  }
}
