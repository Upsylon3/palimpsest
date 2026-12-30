import {
  displayName,
  type EntityRef,
  type Place,
  type World,
  type YearState,
} from "@palimpsest/core";
import {
  LABEL_STYLE,
  landWordings,
  REALM_TIGHT_SIZE,
  seaNameSize,
  sizedRealmWordings,
  type LabelStyle,
  type Wording,
} from "../map/labels/candidates.js";
import type { TextMeasure } from "../map/labels/measure.js";
import { REALM_OVERFLOW } from "../map/labels/place.js";
import type { MapViewKind } from "../map/overlay/views.js";
import type { GlobeFaces } from "./faces.js";
import { northOf, rightOf } from "./globe-camera.js";
import { RealmSites, siteLevel, type Site } from "./sites.js";

/** A name that is painted on the globe: it lies on the ground there, level with the parallel. */
export interface GlobeName {
  ref: EntityRef;
  /** The middle of the name, on the unit sphere. */
  at: Place;
  lines: readonly string[];
  /** CSS px, as seen in the middle of the globe. */
  size: number;
  width: number;
  style: LabelStyle;
}

/** The oceans have wide capitals as the lands do, in the ink of the water. */
const OCEAN: LabelStyle = { ...LABEL_STYLE.water, spacing: LABEL_STYLE.continent.spacing };
/** The name of a land or an ocean comes back after so many px. */
const LANDS_APART = 1000;
const OCEANS_APART = 600;
/** Height of a line as a multiple of its size, and the air kept round a name, CSS px. */
export const LINE = 1.15;
const AIR = 2;
/** No realm's name is narrower than this at its smallest: so much room its land must have at least. */
const LEAST_LETTERS = 2;

interface Candidate {
  ref: EntityRef;
  sites: readonly Site[];
  style: LabelStyle;
  /** The ways to write it in a place, in the order to try them. */
  ways(site: Site): readonly Wording[];
  /** How far a name may run beyond the room it has. */
  overflow?: number;
  /** The name stands again in another place so many px away; without it only once. */
  apart?: number;
  /** The room at another place close by, or null where it may not stand. */
  roomAt?(at: Place): number | null;
}

/** The names on a globe in a year of its world, for a reader this near, in the order of their weight. */
export type GlobeNames = (
  state: YearState,
  kmPerPx: number,
  kind: MapViewKind,
  isPlaying?: boolean,
) => readonly GlobeName[];

export function createGlobeNames(
  world: World,
  faces: GlobeFaces,
  measure: TextMeasure,
): GlobeNames {
  const { society, geography, provinces } = world;
  const { realms } = society.history;
  const sitesOf = new RealmSites(siteLevel(faces.levels), faces.radius, realms.length);
  const area = new Float64Array(realms.length);
  let year: YearState | null = null;
  let wasPlaying = false;

  const nameIn = (id: number | undefined, at: number): string | null => {
    const name = id === undefined || id < 0 ? undefined : society.names[id];
    return name !== undefined && name.coinedYear <= at ? name.text : null;
  };

  /** Lands and waters whose name is known, the largest first. */
  function ground(state: YearState, pxPerKm: number): Candidate[] {
    const out: (Candidate & { areaKm2: number })[] = [];
    for (const { ref, sites } of faces.sites) {
      if (ref.kind === "landmass") {
        const { areaKm2 } = geography.landmasses[ref.id]!;
        const text = nameIn(society.features.landmass[ref.id], state.year)?.toUpperCase();
        if (text === undefined) continue;
        const ways = ({ width }: Site) => landWordings(text, areaKm2, width, pxPerKm, measure);
        out.push({ ref, sites, style: LABEL_STYLE.continent, ways, apart: LANDS_APART, areaKm2 });
      } else if (ref.kind === "water") {
        const body = geography.waterBodies[ref.id]!;
        const name = nameIn(society.features.waterBody[ref.id], state.year);
        if (name === null) continue;
        const isOcean = body.kind === "ocean";
        const lines = [isOcean ? name.toUpperCase() : name];
        const ways = ({ width }: Site) => [{ lines, size: seaNameSize(body), extent: width }];
        const style = isOcean ? OCEAN : LABEL_STYLE.water;
        out.push({ ref, sites, style, ways, apart: OCEANS_APART, areaKm2: body.areaKm2 });
      } else {
        const name = nameIn(society.features.lake[ref.id], state.year);
        if (name === null) continue;
        const ways = ({ width }: Site) => [{ lines: [name], size: 11, extent: width }];
        out.push({ ref, sites, style: LABEL_STYLE.lake, ways, areaKm2: 0 });
      }
    }
    return out.sort((a, b) => b.areaKm2 - a.areaKm2);
  }

  /** The realms that have room for a name, the largest first. */
  function realmsWithRoom(state: YearState, pxPerKm: number): Candidate[] {
    const least = REALM_TIGHT_SIZE * LEAST_LETTERS;
    const out: Candidate[] = [];
    const large = [...area.keys()].filter((r) => 3 * Math.sqrt(area[r]!) * pxPerKm > least);
    for (const r of large.sort((a, b) => area[b]! - area[a]!)) {
      const site = sitesOf.siteOf(r);
      if (site === null || site.width * pxPerKm < least) continue;
      const ref: EntityRef = { kind: "realm", id: r };
      const full = displayName(world, ref, state.year).toUpperCase();
      const bare = society.names[realms[r]!.nameId]?.text;
      out.push({
        ref,
        sites: [site],
        style: LABEL_STYLE.realm,
        ways: ({ width, reach }) =>
          sizedRealmWordings(full, bare, area[r]!, width, reach, pxPerKm, measure),
        overflow: REALM_OVERFLOW,
        roomAt: (at) => (sitesOf.holds(r, at) ? sitesOf.rowAt(r, at).width : null),
      });
    }
    return out;
  }

  return (state, kmPerPx, kind, isPlaying = false) => {
    if (state !== year || (wasPlaying && !isPlaying)) {
      sitesOf.goTo(state, isPlaying);
      area.fill(0);
      provinces.provinces.forEach(({ areaKm2 }, p) => {
        const r = state.provinceOwner[p]!;
        if (r >= 0 && state.realmAlive[r] === 1) area[r]! += areaKm2;
      });
      [year, wasPlaying] = [state, isPlaying];
    }
    const pxPerKm = 1 / kmPerPx;
    const lands = ground(state, pxPerKm);
    const isWide = ({ style }: Candidate): boolean =>
      style === LABEL_STYLE.continent || style === OCEAN;
    return placed(
      [
        ...lands.filter(isWide),
        ...(kind === "land" ? [] : realmsWithRoom(state, pxPerKm)),
        ...lands.filter((c) => !isWide(c)),
      ],
      faces.radius * pxPerKm,
      pxPerKm,
      measure,
    );
  };
}

/** What a name covers, with its axes on the unit sphere. */
interface Placed extends GlobeName {
  east: Place;
  north: Place;
  halfWidth: number;
  halfHeight: number;
  /** From its middle to a corner. */
  reach: number;
}

const dot = (a: Place, b: Place): number => a.x * b.x + a.y * b.y + a.z * b.z;

/** One after the other each gets a place where it covers none before it, or none at all. */
function placed(
  candidates: readonly Candidate[],
  radiusPx: number,
  pxPerKm: number,
  measure: TextMeasure,
): GlobeName[] {
  const out: Placed[] = [];
  /** How far a place lies east and north of the middle of a name, px. */
  const apart = (from: Placed, to: Place): [number, number] | null =>
    dot(from.at, to) <= 0 ? null : [dot(from.east, to) * radiusPx, dot(from.north, to) * radiusPx];
  const isOver = (a: Placed, b: Placed): boolean => {
    const way = apart(a, b.at);
    return (
      way !== null &&
      Math.abs(way[0]) < a.halfWidth + b.halfWidth &&
      Math.abs(way[1]) < a.halfHeight + b.halfHeight
    );
  };
  /** Whether they are too far apart for that, which is asked of nearly all pairs. */
  const isFar = (a: Placed, b: Placed): boolean =>
    2 * (1 - dot(a.at, b.at)) * radiusPx ** 2 > (a.reach + b.reach) ** 2;
  // East is not the same way for both: near a pole that makes a difference.
  const blocking = (name: Placed): Placed | undefined =>
    out.find((other) => !isFar(other, name) && (isOver(other, name) || isOver(name, other)));

  for (const c of candidates) {
    const { ref, style, overflow = 1 } = c;
    const own: Placed[] = [];
    for (const site of c.sites) {
      const isNear = own.some((other) => {
        const way = apart(other, site.at);
        return way !== null && Math.hypot(...way) < (c.apart ?? Infinity);
      });
      if (isNear) continue;
      const name = write(c, site);
      if (name === null) continue;
      own.push(name);
      out.push(name);
      if (c.apart === undefined) break;
    }

    function write(c: Candidate, site: Site): Placed | null {
      for (const { lines, size, extent = Infinity } of c.ways(site)) {
        const width = Math.max(...lines.map((line) => measure(line, size, style)));
        const halfWidth = width / 2 + AIR;
        const halfHeight = (size * LINE * lines.length) / 2 + AIR;
        const set = (at: Place): Placed => {
          const north = northOf(at);
          return {
            ref,
            at,
            lines,
            size,
            width,
            style,
            north,
            east: rightOf({ at, up: north }),
            halfWidth,
            halfHeight,
            reach: Math.hypot(halfWidth, halfHeight),
          };
        };
        if (width > extent * pxPerKm * overflow) continue;
        const name = set(site.at);
        const block = blocking(name);
        if (block === undefined) return name;
        if (c.roomAt === undefined) continue;
        // Just above what is in the way, or just below it.
        const above = dot(block.north, name.at) * radiusPx;
        const clear = block.halfHeight + name.halfHeight + 0.5;
        for (const up of above > 0
          ? [clear - above, -clear - above]
          : [-clear - above, clear - above]) {
          const t = up / radiusPx;
          const at = {
            x: site.at.x * Math.cos(t) + name.north.x * Math.sin(t),
            y: site.at.y * Math.cos(t) + name.north.y * Math.sin(t),
            z: site.at.z * Math.cos(t) + name.north.z * Math.sin(t),
          };
          const room = c.roomAt(at);
          if (room === null || width > room * pxPerKm * overflow) continue;
          const moved = set(at);
          if (blocking(moved) === undefined) return moved;
        }
      }
      return null;
    }
  }
  return out;
}
