import type { Settlement, YearState } from "@palimpsest/core";
import { INK, LAND } from "../atlas/palette.js";

export type SymbolKind = "village" | "town" | "city" | "ruin";

export interface PlacedSymbol {
  /** Settlement id. */
  id: number;
  kind: SymbolKind;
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
/** At most one symbol in a square of this many tile px. */
export const THIN_PX = 24;

/**
 * The symbols to draw at tile level `level` (`scale` device px per km) in the world as `state`
 * has it. A settlement that stands shows as a village, town or city by its role in `state`; one
 * abandoned in or before `state.year` shows as a ruin; one not yet founded shows nothing. The
 * seats of living realms are marked as capitals and always shown, whatever their size and
 * however close to another symbol. Then the others are thinned: taken by
 * population, largest first (a ruin counts as 0, ties to the lower id), each is kept unless a
 * kept one lies within `THIN_PX` of it in both x and y. The result is the same for every tile,
 * so a symbol on a tile border is drawn identically on both sides.
 */
export function chooseSymbols(
  settlements: readonly Settlement[],
  xy: Float32Array,
  state: YearState,
  level: number,
  scale: number,
): PlacedSymbol[] {
  const capitals = new Set<number>();
  state.realmAlive.forEach((alive, r) => {
    const c = state.realmCapital[r]!;
    if (alive === 1 && c >= 0) capitals.add(c);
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
    candidates.push({
      s: {
        id,
        kind,
        capital: capitals.has(id) && kind !== "ruin",
        x: xy[2 * id]!,
        y: xy[2 * id + 1]!,
      },
      population,
    });
  }
  // Seats first (they are never thinned), then by population.
  candidates.sort(
    (p, q) =>
      Number(q.s.capital) - Number(p.s.capital) || q.population - p.population || p.s.id - q.s.id,
  );

  const cell = THIN_PX / scale; // km
  const grid = new Map<string, PlacedSymbol[]>();
  const kept: PlacedSymbol[] = [];
  for (const { s } of candidates) {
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

/** The radius of each symbol's body (tile px), and with its stroke, which the labels keep clear of. */
const BODY = { village: 2.3, town: 3.8, city: 5.6 } as const;
export const SYMBOL_RADIUS = {
  village: BODY.village,
  town: BODY.town + SYMBOL_LINE / 2,
  city: BODY.city + 0.75,
  /** The cross of a ruin. */
  ruin: 4,
} as const;
/** A capital's star: its outer radius, and how far its centre is above the symbol's centre, by role (tile px). */
export const STAR_RADIUS = 6.5;
export const STAR_UP = { village: 9.5, town: 11, city: 13 } as const;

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
 * Draws one symbol with its centre at (x, y) tile px, in ink on the parchment: a village is a
 * dot, a town a ring with a dot, a city a double ring, a ruin a small cross; a capital also has
 * a star above it.
 */
export function drawSymbol(
  ctx: CanvasRenderingContext2D,
  s: Pick<PlacedSymbol, "kind" | "capital">,
  x: number,
  y: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = SYMBOL_LINE;
  ctx.lineCap = "round";
  switch (s.kind) {
    case "village":
      ctx.beginPath();
      ctx.arc(0, 0, BODY.village, 0, Math.PI * 2);
      ctx.fill();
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
      ctx.stroke();
      break;
  }
  if (s.capital) {
    const up =
      s.kind === "city" ? STAR_UP.city : s.kind === "town" ? STAR_UP.town : STAR_UP.village;
    star(ctx, 0, -up, STAR_RADIUS);
    ctx.fillStyle = INK;
    ctx.fill();
  }
  ctx.restore();
}
