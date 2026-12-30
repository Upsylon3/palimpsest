import {
  middleOf as middleOfCells,
  NO_SHEET,
  onSheet,
  placeOf as placeOfCell,
  type Atlas,
  type Place,
  type RoundMesh,
  type World,
} from "@palimpsest/core";
import { globeLimits, globeOver, globeWith, type GlobeCamera } from "../globe/globe-camera.js";
import {
  cameraAt,
  cameraFor,
  clearOf,
  MAX_SCALE,
  middleOf,
  type Bounds,
  type Inset,
  type Point,
  type Viewport,
} from "../map/camera.js";
import { globeCamera, sheetFor } from "../sheets/passing.js";
import type { Steering } from "../sheets/steering.js";
import type { Goal, Whole } from "./use-map-state.js";

/**
 * From farther away the reader is taken so near to a place that this much is in view, as a share of
 * the radius: 3,200 km of a planet as large as the Earth.
 */
const NEAR_BY = 0.5;
/** What the globe shows whole takes this share of the part of the view that nothing covers. */
const ROOM = 0.8;

/** A view of a planet, and the sheet it lies on: null for the globe alone. */
export interface PlanetView {
  view: GlobeCamera;
  sheet: number | null;
}

interface Planet {
  world: World;
  mesh: RoundMesh;
  atlas: Atlas;
  /** The sheet that lies open. */
  open: () => number | null;
  /** Where the sign of a settlement is on a sheet, km, once that has been drawn. */
  signOn: (sheet: number, settlement: number) => Point | null;
  /** The cells of what is to be seen whole. */
  cellsOf: (whole: Whole) => readonly number[];
}

/**
 * Turns what the screen asks for into views of a planet. It remembers how far the globe has made
 * way for the panels: from the middle of the view to the point that has what was there, CSS px.
 */
export function planetGoals({ world, mesh, atlas, open, signOn, cellsOf }: Planet) {
  const { radius } = mesh;
  let aside: Point = { x: 0, y: 0 };
  const unit = ({ x, y, z }: Place): Place => ({ x: x / radius, y: y / radius, z: z / radius });

  /** The view that has a place, km, at a point of the screen: on its sheet, if that opens there. */
  const viewWith = (place: Place, on: Point, kmPerPx: number, vp: Viewport): PlanetView => {
    const nearest = atlas.sheetOf[mesh.cellAt(place)] ?? NO_SHEET;
    const sheet = sheetFor({ kmPerPx }, vp, radius, nearest, open());
    if (sheet === null) return { view: globeWith(unit(place), on, kmPerPx, vp, radius), sheet };
    const plan = atlas.plans[sheet]!;
    const flat = cameraAt(onSheet(plan, radius, place), on, 1 / kmPerPx, vp);
    return { view: globeCamera(flat, plan, radius), sheet };
  };

  /** The view that shows some cells whole, on the sheet with most of them if they all are on it. */
  const viewOf = (cells: readonly number[], vp: Viewport, inset: Inset): PlanetView => {
    const counts = new Map<number, number>();
    for (const c of cells) counts.set(atlas.sheetOf[c]!, (counts.get(atlas.sheetOf[c]!) ?? 0) + 1);
    const [nearest] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a));
    const plan = atlas.plans[nearest];
    if (plan !== undefined) {
      const bounds = boundsOn(plan, cells);
      const flat = cameraFor(bounds, vp, inset, plan);
      const isOn = bounds[0] >= 0 && bounds[1] >= 0 && bounds[2] <= plan.width;
      const sheet = sheetFor({ kmPerPx: 1 / flat.scale }, vp, radius, nearest, open());
      if (isOn && bounds[3] <= plan.height && sheet !== null)
        return { view: globeCamera(flat, plan, radius), sheet };
    }
    const middle = unit(middleOfCells(mesh, cells));
    /** The cosine of the angle from the middle to the farthest of them. */
    let least = 1;
    for (const c of cells) {
      const { x, y, z } = unit(placeOfCell(mesh, c));
      least = Math.min(least, x * middle.x + y * middle.y + z * middle.z);
    }
    const width = 2 * radius * (least <= 0 ? 1 : Math.sqrt(1 - least * least));
    const free = Math.min(
      vp.widthCss - inset.left - inset.right,
      vp.heightCss - inset.top - inset.bottom,
    );
    const { closest, farthest } = globeLimits(vp, radius);
    const kmPerPx = Math.min(farthest, Math.max(closest, width / (ROOM * Math.max(1, free))));
    return { view: globeWith(middle, middleOf(vp, inset), kmPerPx, vp, radius), sheet: null };
  };
  const boundsOn = (plan: Atlas["plans"][number], cells: readonly number[]): Bounds => {
    const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const c of cells) {
      const { x, y } = onSheet(plan, radius, placeOfCell(mesh, c));
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
    return box;
  };

  /** The view that ends a flight which sets off now, where the panels cover `inset`. */
  return (
    to: Goal,
    from: GlobeCamera,
    vp: Viewport,
    steering: Steering,
    inset: Inset,
  ): PlanetView => {
    const middle = { x: vp.widthCss / 2, y: vp.heightCss / 2 };
    const free = middleOf(vp, inset);
    const beside = { x: free.x - middle.x, y: free.y - middle.y };
    if ("camera" in to) {
      const sheet = open();
      const plan = sheet === null ? undefined : atlas.plans[sheet];
      return { view: plan ? globeCamera(to.camera, plan, radius) : from, sheet };
    }
    if ("whole" in to) {
      const cells = to.whole === null ? [] : cellsOf(to.whole);
      aside = cells.length === 0 ? { x: 0, y: 0 } : beside;
      if (cells.length > 0) return viewOf(cells, vp, inset);
      return { view: globeOver(from.at, globeLimits(vp, radius).farthest), sheet: null };
    }
    if ("sign" in to) {
      aside = beside;
      const { cell } = world.society.history.settlements[to.sign]!;
      const sheet = atlas.sheetOf[cell]!;
      const plan = atlas.plans[sheet]!;
      const at = signOn(sheet, to.sign) ?? onSheet(plan, radius, placeOfCell(mesh, cell));
      return { view: globeCamera(cameraAt(at, free, MAX_SCALE, vp), plan, radius), sheet };
    }
    if ("at" in to) {
      aside = beside;
      const near = (NEAR_BY * radius) / Math.max(vp.widthCss, vp.heightCss);
      return viewWith(to.at, free, Math.min(from.kmPerPx, near), vp);
    }
    // Only as far as it takes, at the same zoom: what lies in the middle moves to `ends`.
    let ends = { x: 0, y: 0 };
    if ("clear" in to) {
      const at = to.clear === null ? middle : steering.pointOf(from, unit(to.clear));
      if (at === null) return viewWith(to.clear!, free, from.kmPerPx, vp);
      const seen = clearOf(at, vp, inset);
      ends = { x: aside.x + seen.x - at.x, y: aside.y + seen.y - at.y };
    }
    const [right, up] = [aside.x - ends.x, ends.y - aside.y];
    aside = ends;
    const stays = right === 0 && up === 0;
    return { view: stays ? from : steering.step(from, right, up), sheet: open() };
  };
}
