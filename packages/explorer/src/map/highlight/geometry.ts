import { displayName, type EntityRef, type FlatWorld, type YearState } from "@palimpsest/core";
import { latest } from "../../state/kept.js";
import { placeOf } from "../../ui/pages/place-of.js";
import { refKey } from "../../ui/refs.js";
import { rangeAxes } from "../labels/candidates.js";
import { realmSitesOf } from "../labels/sites.js";
import type { OverlayScene } from "../overlay/overlay-scene.js";
import { treasureWay, type RouteLine } from "../overlay/routes.js";
import { thingsLit } from "./things.js";

/** What lights up on the map for one thing named in text, in one year. Every place is in km. */
export interface Highlight {
  ref: EntityRef;
  /**
   * Province outlines: the chain ids, and the same border joined into closed loops (x,y in km)
   * that run with the inside on their left, for the wash. Ink 1 is a war's second side.
   */
  outlines: Array<{ chains: Int32Array; loops: Float32Array[]; ink: 0 | 1; dashed: boolean }>;
  /** A small ring marks a place where a treasure lay once. */
  rings: Array<{ x: number; y: number; dashed: boolean; small: boolean }>;
  /** A war's battle sites. */
  crosses: Array<{ x: number; y: number }>;
  /** Route ids, drawn bold. */
  routes: number[];
  /**
   * The way of a treasure from place to place, the latest last and in the most ink (a share of
   * it), each with an arrow half way; dashed where nobody saw it go.
   */
  ways: Array<{ line: RouteLine; ink: number; dashed: boolean; arrow: Arrow | null }>;
  name: { text: string; x: number; y: number } | null;
  /** minX, minY, maxX, maxY of everything above, or null when nothing lights up. */
  bounds: readonly [number, number, number, number] | null;
}

/** A point and the direction there, of length 1, x and y in km. */
export interface Arrow {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

type Scene = Pick<OverlayScene, "chains" | "chainsOfProvince">;

/**
 * The chains with exactly one side in `provinces`: the outline of the set. A coast chain (one side
 * water) counts when its province is in the set. Ascending chain ids.
 */
export function outlineChains(scene: Scene, provinces: Iterable<number>): Int32Array {
  const rows = scene.chainsOfProvince;
  const inSet = new Uint8Array(rows.start.length - 1);
  const list: number[] = [];
  for (const p of provinces) {
    if (p < 0 || p >= inSet.length || inSet[p] === 1) continue;
    inSet[p] = 1;
    list.push(p);
  }
  const side = (p: number): number => (p >= 0 ? inSet[p]! : 0);
  const out: number[] = [];
  for (const p of list) {
    for (let i = rows.start[p]!; i < rows.start[p + 1]!; i++) {
      const c = rows.items[i]!;
      const { a, b } = scene.chains[c]!;
      // A chain between two provinces of the set is inside it; one with a single side in it is
      // reached only from that side, so it is listed once.
      if (side(a) !== side(b)) out.push(c);
    }
  }
  return Int32Array.from(out).sort();
}

/**
 * The outline `chains` of `provinces` joined into closed loops, each chain turned so the set is on
 * its left: filled with the non-zero rule they cover the set, holes and all. Chains meet at
 * junctions whose point every chain there shares exactly, so their ends match.
 */
export function outlineLoops(
  scene: Pick<OverlayScene, "chains">,
  chains: Int32Array,
  provinces: Iterable<number>,
): Float32Array[] {
  const inSet = new Set(provinces);
  const pieces = [...chains].map((c) => {
    const { a, points } = scene.chains[c]!;
    if (inSet.has(a)) return points;
    // The set is on the right: walk the chain backwards.
    const back = new Float32Array(points.length);
    for (let i = 0; i < points.length; i += 2) {
      back[points.length - 2 - i] = points[i]!;
      back[points.length - 1 - i] = points[i + 1]!;
    }
    return back;
  });
  const key = (pts: Float32Array, i: number): string => `${pts[i]},${pts[i + 1]}`;
  const startsAt = new Map<string, number[]>();
  pieces.forEach((pts, i) => {
    const k = key(pts, 0);
    const list = startsAt.get(k);
    if (list === undefined) startsAt.set(k, [i]);
    else list.push(i);
  });
  const used = new Uint8Array(pieces.length);
  const loops: Float32Array[] = [];
  for (let first = 0; first < pieces.length; first++) {
    if (used[first] === 1) continue;
    used[first] = 1;
    const out: number[] = [...pieces[first]!];
    const start = key(pieces[first]!, 0);
    let end = key(pieces[first]!, pieces[first]!.length - 2);
    while (end !== start) {
      const next = startsAt.get(end)?.find((i) => used[i] === 0);
      if (next === undefined) break;
      used[next] = 1;
      const pts = pieces[next]!;
      for (let i = 2; i < pts.length; i++) out.push(pts[i]!);
      end = key(pts, pts.length - 2);
    }
    loops.push(Float32Array.from(out));
  }
  return loops;
}

/** Where a thing's name goes: its usual label site when it has one that does not move. */
function nameSite(
  world: FlatWorld,
  scene: OverlayScene,
  ref: EntityRef,
  state: YearState,
): { x: number; y: number } | null {
  const s = scene.labelSites;
  const mesh = world.geography.mesh;
  switch (ref.kind) {
    case "realm": {
      const at = realmSitesOf(world, s, state).sites;
      if ((at.cell[ref.id] ?? -1) >= 0) return { x: at.chordX[ref.id]!, y: at.chordY[ref.id]! };
      break;
    }
    case "province":
      if ((s.province.cell[ref.id] ?? -1) >= 0) {
        return { x: s.province.chordX[ref.id]!, y: s.province.chordY[ref.id]! };
      }
      break;
    case "landmass":
      if ((s.landmass.cell[ref.id] ?? -1) >= 0) {
        return { x: s.landmass.chordX[ref.id]!, y: s.landmass.chordY[ref.id]! };
      }
      break;
    case "lake": {
      const cell = s.lake.cell[ref.id] ?? -1;
      if (cell >= 0) return { x: mesh.x[cell]!, y: mesh.y[cell]! };
      break;
    }
    case "water": {
      const i = s.seaBody.indexOf(ref.id);
      if (i >= 0) return { x: s.seaChordX[i]!, y: s.seaChordY[i]! };
      break;
    }
    case "range": {
      const axis = rangeAxes(world)[ref.id];
      if (axis !== undefined) return { x: axis.x, y: axis.y };
      break;
    }
    case "war": {
      // A war is named over the land it is fought for.
      const goal = world.society.history.wars[ref.id]?.goal[0];
      if (goal !== undefined) return placeOf(world, scene, { kind: "province", id: goal }, state);
      break;
    }
    default:
      break;
  }
  return placeOf(world, scene, ref, state);
}

/** `highlightOf` without the cache: what the test hook times. */
export function computeHighlight(
  world: FlatWorld,
  scene: OverlayScene,
  states: (year: number) => YearState,
  ref: EntityRef,
  viewed: number,
): Highlight {
  const { year, state, dashed, ...things } = thingsLit(world, states, ref, viewed);
  const lit: Highlight = {
    ref,
    outlines: [],
    rings: [],
    crosses: [],
    routes: things.routes.filter((r) => scene.routes.lines[r] !== undefined),
    ways: [],
    name: null,
    bounds: null,
  };
  const site = nameSite(world, scene, ref, state);

  for (const { provinces, ink } of things.lands) {
    const chains = outlineChains(scene, provinces);
    lit.outlines.push({ chains, loops: outlineLoops(scene, chains, provinces), ink, dashed });
  }
  for (const { of, small, dashed } of things.rings) {
    const canal = of.kind === "landmark" ? scene.routes.canals.get(of.id)?.line : undefined;
    const at = of === ref ? site : placeOf(world, scene, of, state);
    if (canal !== undefined) lit.ways.push({ line: canal, ink: 1, dashed, arrow: null });
    else if (at !== null) lit.rings.push({ x: at.x, y: at.y, dashed, small });
  }
  for (const id of things.battles) {
    const at = placeOf(world, scene, { kind: "event", id }, state);
    if (at !== null) lit.crosses.push(at);
  }
  if (things.moves.length > 0) {
    const way = treasureWay(world, scene.spotXY, ref.id);
    for (const { stay, ink, dashed } of things.moves) {
      const line = way[stay] ?? null;
      if (line !== null) lit.ways.push({ line, ink, dashed, arrow: halfWay(line) });
    }
  }
  lit.bounds = boundsOf(scene, lit);
  // A thing of another sheet is named here over what it has on this one.
  const [x0, y0, x1, y1] = lit.bounds ?? [];
  const at = site ?? (x0 === undefined ? null : { x: (x0 + x1!) / 2, y: (y0! + y1!) / 2 });
  if (ref.kind !== "world" && at !== null) {
    lit.name = { text: displayName(world, ref, year), x: at.x, y: at.y };
    lit.bounds = boundsOf(scene, lit);
  }
  return lit;
}

/** The middle of the longest piece of a way, and where the way leads there. */
function halfWay({ roads, ships }: RouteLine): Arrow | null {
  let best: Arrow | null = null;
  let most = 0;
  for (const piece of [...roads, ...ships]) {
    const steps: number[] = [];
    let length = 0;
    for (let i = 2; i < piece.length; i += 2) {
      length += Math.hypot(piece[i]! - piece[i - 2]!, piece[i + 1]! - piece[i - 1]!);
      steps.push(length);
    }
    if (length <= most) continue;
    most = length;
    const k = steps.findIndex((s) => s >= length / 2);
    const [ax, ay, bx, by] = piece.subarray(2 * k, 2 * k + 4) as unknown as number[];
    const step = Math.hypot(bx! - ax!, by! - ay!) || 1;
    const share = (length / 2 - (steps[k - 1] ?? 0)) / step;
    const [dx, dy] = [(bx! - ax!) / step, (by! - ay!) / step];
    best = { x: ax! + dx * share * step, y: ay! + dy * share * step, dx, dy };
  }
  return best;
}

function boundsOf(scene: OverlayScene, lit: Highlight): Highlight["bounds"] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const add = (ax: number, ay: number, bx: number, by: number): void => {
    if (ax < x0) x0 = ax;
    if (ay < y0) y0 = ay;
    if (bx > x1) x1 = bx;
    if (by > y1) y1 = by;
  };
  for (const o of lit.outlines) {
    for (const c of o.chains) {
      const b = scene.chainBounds;
      add(b[4 * c]!, b[4 * c + 1]!, b[4 * c + 2]!, b[4 * c + 3]!);
    }
  }
  for (const p of [...lit.rings, ...lit.crosses]) add(p.x, p.y, p.x, p.y);
  for (const { bounds: b } of [
    ...lit.routes.map((r) => scene.routes.lines[r]!),
    ...lit.ways.map((w) => w.line),
  ]) {
    if (Number.isFinite(b[0]!)) add(b[0]!, b[1]!, b[2]!, b[3]!);
  }
  if (lit.name !== null) add(lit.name.x, lit.name.y, lit.name.x, lit.name.y);
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}

/** How many highlights are kept: a pointer sweeping a page meets a few dozen names. */
export const HIGHLIGHTS_KEPT = 64;

const kept = new WeakMap<OverlayScene, (key: string, make: () => Highlight) => Highlight>();

/**
 * What lights up for `ref` as of `year` (`thingsLit`), as the map has it. The HIGHLIGHTS_KEPT
 * latest results are kept per scene.
 */
export function highlightOf(
  world: FlatWorld,
  scene: OverlayScene,
  states: (year: number) => YearState,
  ref: EntityRef,
  year: number,
): Highlight {
  let known = kept.get(scene);
  if (known === undefined) kept.set(scene, (known = latest(HIGHLIGHTS_KEPT)));
  return known(`${refKey(ref)}:${year}`, () => computeHighlight(world, scene, states, ref, year));
}
