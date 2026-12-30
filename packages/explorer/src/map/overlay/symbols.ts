import {
  LANDMARK_STATE,
  isElsewhere,
  type FlatWorld,
  type Landmark,
  type LandmarkKind,
  type Settlement,
  type Way,
  type World,
  type YearState,
} from "@palimpsest/core";
import { EMBER, INK, LAND } from "../atlas/palette.js";
import { PAPER, SIGN_CASING_ALPHA, SIGN_CASING_SIDE } from "./palette.js";

export type SymbolKind = "village" | "town" | "city" | "ruin";

/** What a village is drawn as: a tent for herders, a tower for hill people, a dot for the others. */
export type VillageLook = "dot" | "tent" | "tower";
const LOOKS: Partial<Record<Way, VillageLook>> = { herding: "tent", hills: "tower" };

export interface PlacedSymbol {
  /** Settlement id. */
  id: number;
  kind: SymbolKind;
  look: VillageLook;
  /** The seat of a living realm: drawn with a star. */
  capital: boolean;
  /** km */
  x: number;
  y: number;
}

/** The first tile levels that show towns, ruins and villages (cities show at every level). */
export const TOWN_LEVEL = 2;
export const RUIN_LEVEL = 3;
export const VILLAGE_LEVEL = 4;
/** At most one symbol in a square of this many CSS px. */
export const THIN_PX = 24;
/** Air kept between two capitals' symbols (with their stars), CSS px. */
export const CAPITAL_AIR_PX = 4;

interface Records {
  settlements: readonly Settlement[];
  landmarks: readonly Landmark[];
}
const onMap = new WeakMap<FlatWorld, Records>();

/** The settlements and landmarks of a world that have a place on its map: a sheet knows those of all its planet. */
export function recordsOnMap(world: FlatWorld): Records {
  let records = onMap.get(world);
  if (!records) {
    const { settlements, landmarks } = world.society.history;
    const isHere = ({ cell }: { cell: number }): boolean =>
      !isElsewhere(world.geography.mesh, cell);
    records = { settlements: settlements.filter(isHere), landmarks: landmarks.filter(isHere) };
    onMap.set(world, records);
  }
  return records;
}

/**
 * The symbols to draw at tile level `level` (`scale` device px per km) in the world as `state`
 * has it. A settlement that stands shows as a village, town or city by its role in `state`; one
 * abandoned in or before `state.year` shows as a ruin; one not yet founded shows nothing. The
 * seats of living realms are marked as capitals and shown whatever their size and however close
 * to another settlement, but two capitals whose symbols (star included) would come within
 * `CAPITAL_AIR_PX` of each other show only the seat of the realm with more people, so the other
 * appears from the zoom at which they separate (ties to the lower settlement id). Then the others
 * are thinned: taken by
 * population, largest first (a ruin counts as 0, ties to the lower id), each is kept unless a
 * kept one lies within `THIN_PX` of it in both x and y. The result is the same for every tile,
 * so a symbol on a tile border is drawn identically on both sides. A village has the look of the
 * people that founded it, one of `peoples`.
 */
export function chooseSymbols(
  settlements: readonly Settlement[],
  xy: Float32Array,
  state: YearState,
  level: number,
  scale: number,
  peoples: World["society"]["peoples"] = [],
): PlacedSymbol[] {
  const capitals = new Set<number>();
  // The people of the realm each capital is the seat of: the larger realm keeps a crowded seat.
  const realmPeople = new Float64Array(state.realmAlive.length);
  state.provinceOwner.forEach((owner, p) => {
    if (owner >= 0) realmPeople[owner]! += state.provincePopulation[p] ?? 0;
  });
  const seatPeople = new Map<number, number>();
  state.realmAlive.forEach((alive, r) => {
    const c = state.realmCapital[r]!;
    if (alive === 1 && c >= 0) {
      capitals.add(c);
      seatPeople.set(c, realmPeople[r]!);
    }
  });

  interface Candidate {
    s: PlacedSymbol;
    population: number;
  }
  const candidates: Candidate[] = [];
  for (const rec of settlements) {
    const id = rec.id;
    let kind: SymbolKind;
    let population = 0;
    if (state.settlementAlive[id] === 1) {
      const role = state.settlementRole[id]!;
      kind = role >= 2 ? "city" : role === 1 ? "town" : "village";
      const seat = capitals.has(id);
      // A realm's seat shows at every level, whatever its size.
      if (!seat && kind === "town" && level < TOWN_LEVEL) continue;
      if (!seat && kind === "village" && level < VILLAGE_LEVEL) continue;
      population = state.settlementPopulation[id]!;
    } else if (rec.abandoned >= 0 && rec.abandoned <= state.year && rec.founded <= state.year) {
      if (level < RUIN_LEVEL) continue;
      kind = "ruin";
    } else continue;
    const capital = capitals.has(id) && kind !== "ruin";
    const look = LOOKS[peoples[rec.people]?.culture.subsistence ?? "farming"] ?? "dot";
    candidates.push({
      s: { id, kind, look, capital, x: xy[2 * id]!, y: xy[2 * id + 1]! },
      // A seat is ranked by its realm's people, the others by their own.
      population: capital ? (seatPeople.get(id) ?? 0) : population,
    });
  }
  // Seats first (they are never thinned by the others), then by population.
  candidates.sort(
    (p, q) =>
      Number(q.s.capital) - Number(p.s.capital) || q.population - p.population || p.s.id - q.s.id,
  );

  const cell = THIN_PX / scale; // km
  const grid = new Map<string, PlacedSymbol[]>();
  const kept: PlacedSymbol[] = [];
  const seats: PlacedSymbol[] = [];
  for (const { s } of candidates) {
    if (s.capital) {
      const box = capitalBox(s);
      const crowded = seats.some((o) => {
        const b = capitalBox(o);
        const dx = (o.x - s.x) * scale;
        const dy = (o.y - s.y) * scale;
        return (
          dx + b.left < box.right + CAPITAL_AIR_PX &&
          box.left < dx + b.right + CAPITAL_AIR_PX &&
          dy + b.top < box.bottom + CAPITAL_AIR_PX &&
          box.top < dy + b.bottom + CAPITAL_AIR_PX
        );
      });
      if (crowded) continue;
      seats.push(s);
    }
    const gx = Math.floor(s.x / cell);
    const gy = Math.floor(s.y / cell);
    let clear = true;
    for (let dx = -1; dx <= 1 && clear; dx++) {
      for (let dy = -1; dy <= 1 && clear; dy++) {
        for (const o of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
          if (Math.max(Math.abs(o.x - s.x), Math.abs(o.y - s.y)) * scale < THIN_PX) {
            clear = false;
            break;
          }
        }
      }
    }
    if (!clear && !s.capital) continue;
    kept.push(s);
    const key = `${gx},${gy}`;
    const list = grid.get(key);
    if (list === undefined) grid.set(key, [s]);
    else list.push(s);
  }
  return kept;
}

const SYMBOL_LINE = 1.2;

/** The radius of each symbol's body (CSS px), and with its stroke, which the labels keep clear of. */
const BODY = { village: 2.3, town: 3.8, city: 5.6 } as const;
export const SYMBOL_RADIUS = {
  village: BODY.village,
  town: BODY.town + SYMBOL_LINE / 2,
  city: BODY.city + 0.75,
  /** The cross of a ruin. */
  ruin: 4,
} as const;
/** How far a symbol reaches from its centre, CSS px: a tent and a tower a little farther than a dot. */
export const symbolRadius = (s: Pick<PlacedSymbol, "kind" | "look">): number =>
  s.kind === "village" && s.look !== "dot" ? 3.6 : SYMBOL_RADIUS[s.kind];

/** A capital's star: its outer radius, and how far its centre is above the symbol's centre, by role (CSS px). */
export const STAR_RADIUS = 6.5;
export const STAR_UP = { village: 9.5, town: 11, city: 13 } as const;

/** The box a capital's symbol and star cover, CSS px from the symbol's centre. */
function capitalBox(s: Pick<PlacedSymbol, "kind">): {
  left: number;
  right: number;
  top: number;
  bottom: number;
} {
  const kind = s.kind === "ruin" ? "village" : s.kind;
  const r = SYMBOL_RADIUS[kind];
  const half = Math.max(r, STAR_RADIUS);
  return { left: -half, right: half, top: -(STAR_UP[kind] + STAR_RADIUS), bottom: r };
}

/** A five-pointed star of outer radius `r` centred at (cx, cy). */
function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 === 0 ? r : r * 0.42;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Strokes the path that is set in paper, a little beyond a line `line` px wide, so that what is
 * then drawn on it in ink shows on dark land too.
 */
function paperEdge(ctx: CanvasRenderingContext2D, line = 0): void {
  ctx.save();
  ctx.strokeStyle = PAPER;
  ctx.globalAlpha = SIGN_CASING_ALPHA;
  ctx.lineWidth = line + 2 * SIGN_CASING_SIDE;
  ctx.lineJoin = "round";
  ctx.stroke();
  ctx.restore();
}

/** A village in the ink that is set: about 5 px across, whatever it looks like. */
function drawVillage(ctx: CanvasRenderingContext2D, look: VillageLook, edged: boolean): void {
  ctx.beginPath();
  if (look === "dot") {
    ctx.arc(0, 0, BODY.village, 0, Math.PI * 2);
    if (edged) paperEdge(ctx);
    ctx.fill();
    return;
  }
  if (look === "tent") {
    // Light cloth over crossed poles, and a dark door.
    ctx.moveTo(-0.9, -4.6);
    ctx.lineTo(4, 2.6);
    ctx.lineTo(-4, 2.6);
    ctx.lineTo(0.9, -4.6);
    if (edged) paperEdge(ctx, 1.1);
    ctx.fillStyle = LAND;
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.moveTo(-1.6, 2.6);
    ctx.lineTo(0, -1);
    ctx.lineTo(1.6, 2.6);
    ctx.fill();
  } else {
    ctx.rect(-2, -2, 4, 5);
    for (const x of [-2.6, -0.6, 1.4]) ctx.rect(x, -4, 1.2, 1.4);
    ctx.rect(-2.6, -2.8, 5.2, 1.2);
    if (edged) paperEdge(ctx);
    ctx.fill();
    ctx.fillStyle = LAND;
    ctx.fillRect(-0.6, 1.2, 1.2, 1.8);
  }
  ctx.fillStyle = INK;
}

/**
 * Draws one symbol with its centre at (x, y) tile px, in ink on the parchment: a village is a
 * dot, a tent or a tower, a town a ring with a dot, a city a double ring, a ruin a small cross; a capital also has
 * a star above it. Its sizes are multiplied by `k` (the tile's dpr); `edged` puts paper round
 * what is all ink.
 */
export function drawSymbol(
  ctx: CanvasRenderingContext2D,
  s: Pick<PlacedSymbol, "kind" | "look" | "capital">,
  x: number,
  y: number,
  k = 1,
  edged = false,
): void {
  ctx.save();
  ctx.translate(x, y);
  if (k !== 1) ctx.scale(k, k);
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = SYMBOL_LINE;
  ctx.lineCap = "round";
  switch (s.kind) {
    case "village":
      drawVillage(ctx, s.look, edged);
      break;
    case "town":
      ctx.beginPath();
      ctx.arc(0, 0, BODY.town, 0, Math.PI * 2);
      ctx.fillStyle = LAND;
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 1.3, 0, Math.PI * 2);
      ctx.fillStyle = INK;
      ctx.fill();
      break;
    case "city":
      ctx.beginPath();
      ctx.arc(0, 0, BODY.city, 0, Math.PI * 2);
      ctx.fillStyle = LAND;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 1.4, 0, Math.PI * 2);
      ctx.fillStyle = INK;
      ctx.fill();
      break;
    case "ruin":
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(-4, -4);
      ctx.lineTo(4, 4);
      ctx.moveTo(4, -4);
      ctx.lineTo(-4, 4);
      if (edged) paperEdge(ctx, SYMBOL_LINE);
      ctx.stroke();
      break;
  }
  if (s.capital) {
    const up =
      s.kind === "city" ? STAR_UP.city : s.kind === "town" ? STAR_UP.town : STAR_UP.village;
    star(ctx, 0, -up, STAR_RADIUS);
    if (edged) paperEdge(ctx);
    ctx.fillStyle = INK;
    ctx.fill();
  }
  ctx.restore();
}

/** The first tile level that shows landmarks (the third level). */
export const LANDMARK_LEVEL = 2;
/** At most one landmark in a square of this many CSS px. */
export const LANDMARK_THIN_PX = 14;
/** A landmark in a settlement sits this far right of and below the settlement's symbol, CSS px. */
export const LANDMARK_OFFSET_PX = 8;

/** The atlas symbol a landmark is drawn with. The plan of its town shows a dike or an aqueduct. */
export type LandmarkSymbol =
  | "stones"
  | "temple"
  | "castle"
  | "tower"
  | "bridge"
  | "book"
  | "statue"
  | "arena"
  | "dome"
  | "mug";

export const LANDMARK_SYMBOL: Readonly<Record<LandmarkKind, LandmarkSymbol | null>> = {
  "standing-stones": "stones",
  tomb: "stones",
  shrine: "temple",
  temple: "temple",
  monastery: "temple",
  hillfort: "castle",
  castle: "castle",
  palace: "castle",
  walls: "castle",
  lighthouse: "tower",
  bridge: "bridge",
  school: "book",
  statue: "statue",
  arena: "arena",
  observatory: "dome",
  inn: "mug",
  dike: null,
  aqueduct: null,
  canal: null,
};

export interface PlacedLandmark {
  /** Landmark id. */
  id: number;
  symbol: LandmarkSymbol;
  /** Ruined by the year: drawn in faded ink. */
  ruined: boolean;
  /** km, where the symbol's centre is drawn. */
  x: number;
  y: number;
}

/**
 * The landmarks to draw at tile level `level` (`scale` CSS px per km) in `state`'s year: from
 * `LANDMARK_LEVEL`, every one standing, damaged or ruined (a ruin faded), none while it is being
 * built. One on a settlement's site (in the settlement, or a bridge at its crossing) sits beside
 * the settlement's symbol (`LANDMARK_OFFSET_PX` right and down), one in open country on its cell. They are thinned to one per `LANDMARK_THIN_PX` square,
 * the standing first, then by id. The same for every tile.
 */
export function chooseLandmarks(
  landmarks: readonly Landmark[],
  settlements: readonly Pick<Settlement, "cell">[],
  spotXY: ArrayLike<number>,
  state: YearState,
  level: number,
  scale: number,
): PlacedLandmark[] {
  if (level < LANDMARK_LEVEL) return [];
  const offset = LANDMARK_OFFSET_PX / scale;
  const sites = new Set(settlements.map((s) => s.cell));
  const candidates: PlacedLandmark[] = [];
  for (const l of landmarks) {
    const at = state.landmarkState[l.id] ?? LANDMARK_STATE.none;
    const symbol = LANDMARK_SYMBOL[l.kind];
    if (symbol === null || at < LANDMARK_STATE.standing) continue;
    const shift = l.settlement >= 0 || sites.has(l.cell) ? offset : 0;
    candidates.push({
      id: l.id,
      symbol,
      ruined: at === LANDMARK_STATE.ruined,
      x: spotXY[2 * l.cell]! + shift,
      y: spotXY[2 * l.cell + 1]! + shift,
    });
  }
  candidates.sort((a, b) => Number(a.ruined) - Number(b.ruined) || a.id - b.id);
  const kept: PlacedLandmark[] = [];
  const reach = LANDMARK_THIN_PX / scale;
  for (const c of candidates) {
    if (kept.some((k) => Math.abs(k.x - c.x) < reach && Math.abs(k.y - c.y) < reach)) continue;
    kept.push(c);
  }
  return kept;
}

/**
 * Draws a landmark's symbol with its centre at (x, y) tile px, in ink (faded for a ruin), a few
 * CSS px across, times `k`: standing stones as three uprights, a temple as a pediment on two
 * columns, a castle as a crenellated keep, a tower as a tall narrow keep, a bridge as an arch,
 * a school as an open book, an arena as a ring, an observatory as a dome with a slit, an inn as a
 * mug. `edged` puts paper round it.
 */
export function drawLandmark(
  ctx: CanvasRenderingContext2D,
  l: Pick<PlacedLandmark, "symbol" | "ruined">,
  x: number,
  y: number,
  k = 1,
  edged = false,
): void {
  ctx.save();
  ctx.translate(x, y);
  if (k !== 1) ctx.scale(k, k);
  ctx.globalAlpha = l.ruined ? 0.4 : 0.9;
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = 1;
  ctx.lineJoin = "miter";
  ctx.beginPath();
  switch (l.symbol) {
    case "stones":
      ctx.rect(-3.5, -2, 1.6, 4.5);
      ctx.rect(-0.8, -3.5, 1.6, 6);
      ctx.rect(1.9, -2, 1.6, 4.5);
      if (edged) paperEdge(ctx);
      ctx.fill();
      break;
    case "temple":
      ctx.moveTo(-4, -1.5);
      ctx.lineTo(0, -4);
      ctx.lineTo(4, -1.5);
      ctx.closePath();
      ctx.rect(-3, -0.5, 1.2, 3.5);
      ctx.rect(1.8, -0.5, 1.2, 3.5);
      ctx.rect(-4, 3, 8, 1);
      if (edged) paperEdge(ctx);
      ctx.fill();
      break;
    case "book":
      for (const side of [-1, 1]) {
        ctx.moveTo(side * 0.4, -1.6);
        ctx.lineTo(side * 4, -2.8);
        ctx.lineTo(side * 4, 1.8);
        ctx.lineTo(side * 0.4, 3);
        ctx.closePath();
      }
      if (edged) paperEdge(ctx);
      ctx.fill();
      break;
    case "statue":
      ctx.rect(-2.6, 2.4, 5.2, 1.7);
      ctx.moveTo(-1.4, 2.4);
      ctx.lineTo(-1, -1.6);
      ctx.lineTo(0.7, -1.6);
      ctx.lineTo(2.8, -4.4);
      ctx.lineTo(3.6, -3.8);
      ctx.lineTo(1.2, -0.4);
      ctx.lineTo(1.4, 2.4);
      ctx.closePath();
      ctx.moveTo(1, -3.1);
      ctx.arc(-0.2, -3.1, 1.2, 0, 2 * Math.PI);
      if (edged) paperEdge(ctx);
      ctx.fill();
      break;
    case "arena":
      ctx.ellipse(0, 0, 4.4, 3.2, 0, 0, 2 * Math.PI);
      ctx.moveTo(2.4, 0);
      ctx.ellipse(0, 0, 2.4, 1.3, 0, 0, 2 * Math.PI, true);
      if (edged) paperEdge(ctx);
      ctx.fill();
      break;
    case "dome": {
      const slit = 0.24;
      ctx.moveTo(-3.4, 0);
      ctx.arc(0, 0, 3.4, Math.PI, 1.6 * Math.PI - slit);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.moveTo(0.6, 0);
      ctx.arc(0, 0, 3.4, 1.6 * Math.PI + slit, 2 * Math.PI);
      ctx.closePath();
      ctx.rect(-3.4, 0.9, 6.8, 3);
      if (edged) paperEdge(ctx);
      ctx.fill();
      break;
    }
    case "mug":
      ctx.rect(-3.4, -3.2, 4.8, 6.8);
      ctx.moveTo(1.4, -2.2);
      ctx.lineTo(3.8, -2.2);
      ctx.lineTo(3.8, 2);
      ctx.lineTo(1.4, 2);
      ctx.lineTo(1.4, 0.9);
      ctx.lineTo(2.7, 0.9);
      ctx.lineTo(2.7, -1.1);
      ctx.lineTo(1.4, -1.1);
      ctx.closePath();
      if (edged) paperEdge(ctx);
      ctx.fill();
      break;
    case "castle":
      ctx.moveTo(-3.5, 4);
      ctx.lineTo(-3.5, -3.5);
      ctx.lineTo(-2, -3.5);
      ctx.lineTo(-2, -2);
      ctx.lineTo(-0.75, -2);
      ctx.lineTo(-0.75, -3.5);
      ctx.lineTo(0.75, -3.5);
      ctx.lineTo(0.75, -2);
      ctx.lineTo(2, -2);
      ctx.lineTo(2, -3.5);
      ctx.lineTo(3.5, -3.5);
      ctx.lineTo(3.5, 4);
      ctx.closePath();
      if (edged) paperEdge(ctx);
      ctx.fill();
      break;
    case "tower":
      ctx.moveTo(-1.75, 4);
      ctx.lineTo(-1.75, -3);
      ctx.lineTo(0, -4.5);
      ctx.lineTo(1.75, -3);
      ctx.lineTo(1.75, 4);
      ctx.closePath();
      if (edged) paperEdge(ctx);
      ctx.fill();
      break;
    case "bridge":
      ctx.lineWidth = 1.2;
      ctx.moveTo(-4.5, 1.5);
      ctx.quadraticCurveTo(0, -4, 4.5, 1.5);
      ctx.moveTo(-4.5, -1);
      ctx.lineTo(4.5, -1);
      if (edged) paperEdge(ctx, 1.2);
      ctx.stroke();
      break;
  }
  ctx.restore();
}

/** The first tile level that shows volcanoes. */
export const VOLCANO_LEVEL = 1;
/** Half the width of a volcano's foot, CSS px. */
export const VOLCANO_PX = 9;

/**
 * Draws a volcano with its middle at (x, y) tile px, times `k`: a cone hatched on its right flank,
 * fire in its open top, and smoke that drifts off.
 */
export function drawVolcano(ctx: CanvasRenderingContext2D, x: number, y: number, k = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.strokeStyle = INK;
  ctx.fillStyle = LAND;
  ctx.lineCap = "round";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-VOLCANO_PX, 5);
  ctx.quadraticCurveTo(-3.8, 1.5, -2.4, -4.5);
  ctx.quadraticCurveTo(0, -2.2, 2.4, -4.5);
  ctx.quadraticCurveTo(3.8, 1.5, VOLCANO_PX, 5);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  for (const [topX, topY, footX] of [
    [1.5, -1.6, 1.2],
    [2.5, 0.4, 3.2],
    [3.8, 2.4, 5.2],
  ] as const) {
    ctx.moveTo(topX, topY);
    ctx.lineTo(footX, 4.6);
  }
  ctx.moveTo(0.4, -9.4);
  ctx.quadraticCurveTo(-1.6, -12.4, 2.6, -12);
  ctx.quadraticCurveTo(4.6, -14.4, 8.6, -12.8);
  ctx.stroke();
  ctx.strokeStyle = EMBER;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-1.7, -4.4);
  ctx.quadraticCurveTo(0, -2.8, 1.7, -4.4);
  for (const [foot, tip, up] of [
    [-1, -2.4, -7.4],
    [0, 0, -8.6],
    [1, 2.4, -7.4],
  ] as const) {
    ctx.moveTo(foot, -4.6);
    ctx.lineTo(tip, up);
  }
  ctx.stroke();
  ctx.restore();
}
