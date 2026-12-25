import { INK } from "../../map/atlas/palette.js";
import type { BorderChain } from "../../map/overlay/borders.js";
import {
  REALM_BORDER_ALPHA,
  REALM_BORDER_DASH,
  REALM_BORDER_WIDTH,
  TINT_WASH,
  TINTS,
  WASH_VASSAL,
} from "../../map/overlay/palette.js";
import { stripOf, type Strip } from "../../map/overlay/render-overlay.js";
import { groupLoops, unevenPigment, type WashLoop } from "../../map/overlay/wash.js";
import type { ShowYear, ThinBorders } from "../../worker/show-parts.js";

/** How much of a realm's strength the wash of a people has. */
const PEOPLE_STRENGTH = 0.62;

/** Which tint each realm or people wears, chosen when it is first seen and kept while it is there. */
class Tints {
  private readonly worn = new Map<number, { tint: number; x: number; y: number }>();

  /** `centres` holds x,y per province; two of a tint nearer than about `apart` px clash. */
  constructor(
    private readonly centres: Float64Array,
    private readonly apart: number,
  ) {}

  /** Tells who holds which province now: whoever is new gets the tint least worn around it. */
  update(holders: Int16Array): void {
    const sums = new Map<number, [x: number, y: number, n: number]>();
    holders.forEach((id, p) => {
      if (id < 0) return;
      const sum = sums.get(id) ?? [0, 0, 0];
      if (sum[2] === 0) sums.set(id, sum);
      sum[0] += this.centres[2 * p]!;
      sum[1] += this.centres[2 * p + 1]!;
      sum[2]++;
    });
    for (const id of this.worn.keys()) if (!sums.has(id)) this.worn.delete(id);
    for (const [id, [sx, sy, n]] of sums) {
      if (this.worn.has(id)) continue;
      const x = sx / n;
      const y = sy / n;
      const crowd = new Float64Array(TINTS.length);
      for (const other of this.worn.values()) {
        const near = (other.x - x) ** 2 + (other.y - y) ** 2;
        crowd[other.tint]! += 1 / (near + this.apart ** 2);
      }
      this.worn.set(id, { tint: crowd.indexOf(Math.min(...crowd)), x, y });
    }
  }

  of(id: number): string {
    return TINTS[this.worn.get(id)?.tint ?? 0]!;
  }
}

/** The land of peoples and realms in one year, as washes with darker rims and dotted borders. */
export class Washes {
  private readonly chains: BorderChain[] = [];
  private readonly strips: (Strip | null)[] = [];
  private readonly realms: Tints;
  private readonly peoples: Tints;

  /** `px` of the borders and rims; the world's corner lies at (left, top), `scale` px per km. */
  constructor(
    { a, b, start, points }: ThinBorders,
    scale: number,
    left: number,
    top: number,
    private readonly px: number,
  ) {
    let count = 0;
    for (const p of [...a, ...b]) count = Math.max(count, p + 1);
    const centres = new Float64Array(2 * count);
    const seen = new Float64Array(count);
    for (let i = 0; i < a.length; i++) {
      const line = points.slice(2 * start[i]!, 2 * start[i + 1]!);
      for (let k = 0; k < line.length; k += 2) {
        line[k] = left + line[k]! * scale;
        line[k + 1] = top + line[k + 1]! * scale;
        for (const p of [a[i]!, b[i]!]) {
          if (p < 0) continue;
          centres[2 * p]! += line[k]!;
          centres[2 * p + 1]! += line[k + 1]!;
          seen[p]!++;
        }
      }
      this.chains.push({ a: a[i]!, b: b[i]!, points: line });
      this.strips.push(stripOf(Array.from(line), 1));
    }
    for (let p = 0; p < count; p++) {
      centres[2 * p]! /= seen[p]! || 1;
      centres[2 * p + 1]! /= seen[p]! || 1;
    }
    this.realms = new Tints(centres, 40 * px);
    this.peoples = new Tints(centres, 40 * px);
  }

  /** Paints the year on a clear layer. */
  paint(ctx: CanvasRenderingContext2D, { owner, sphere, people }: ShowYear): void {
    const { width, height } = ctx.canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.lineJoin = "round";
    const free = people.map((id, p) => (owner[p]! < 0 ? id : -1));
    this.peoples.update(people);
    this.realms.update(sphere);
    const strengthOf = new Map<number, number>();
    const tintOf = new Map<number, string>();
    owner.forEach((realm, p) => {
      if (realm < 0 || tintOf.has(realm)) return;
      tintOf.set(realm, this.realms.of(sphere[p]!));
      strengthOf.set(realm, sphere[p] === realm ? 1 : WASH_VASSAL);
    });
    this.wash(
      ctx,
      free,
      (id) => this.peoples.of(id),
      () => PEOPLE_STRENGTH,
    );
    this.wash(
      ctx,
      owner,
      (id) => tintOf.get(id)!,
      (id) => strengthOf.get(id)!,
    );
    unevenPigment(ctx, 0, 0, Math.max(width, height), TINT_WASH.uneven);

    // The realms' borders, dotted along each chain, so the dots stay where they are.
    ctx.beginPath();
    this.chains.forEach(({ a, b, points }) => {
      if (b < 0 || owner[a] === owner[b]) return;
      ctx.moveTo(points[0]!, points[1]!);
      for (let k = 2; k < points.length; k += 2) ctx.lineTo(points[k]!, points[k + 1]!);
    });
    ctx.strokeStyle = INK;
    ctx.globalAlpha = REALM_BORDER_ALPHA;
    ctx.lineWidth = REALM_BORDER_WIDTH * this.px;
    ctx.lineCap = "round";
    ctx.setLineDash(REALM_BORDER_DASH.map((d) => d * this.px));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  /** The washes of the groups that hold the provinces, each darker along its edge. */
  private wash(
    ctx: CanvasRenderingContext2D,
    holders: Int16Array,
    colourOf: (id: number) => string,
    strengthOf: (id: number) => number,
  ): void {
    for (const [id, loops] of groupLoops(this.chains, (p) => holders[p]!)) {
      ctx.fillStyle = colourOf(id);
      ctx.globalAlpha = TINT_WASH.alpha * strengthOf(id);
      ctx.beginPath();
      trace(ctx, loops);
      ctx.fill();
    }
    // The rims, one path for all that look the same.
    const edges = new Map<string, { id: number; list: [strip: Strip, side: number][] }>();
    const add = (id: number, strip: Strip, side: number): void => {
      if (id < 0) return;
      const key = `${colourOf(id)}${strengthOf(id)}`;
      const edge = edges.get(key);
      if (edge) edge.list.push([strip, side]);
      else edges.set(key, { id, list: [[strip, side]] });
    };
    this.chains.forEach(({ a, b }, i) => {
      const strip = this.strips[i];
      const from = holders[a]!;
      const to = b < 0 ? -1 : holders[b]!;
      if (!strip || from === to) return;
      add(from, strip, 1);
      add(to, strip, -1);
    });
    for (const { id, list } of edges.values()) {
      ctx.fillStyle = colourOf(id);
      for (const [width, alpha] of TINT_WASH.rims) {
        ctx.beginPath();
        for (const [strip, side] of list) addStrip(ctx, strip, side * width * this.px);
        ctx.globalAlpha = alpha * strengthOf(id);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}

/**
 * Adds the loops to the canvas's own path. Not to a `Path2D`: there would be hundreds of them for
 * every ten years, and the browser's collector, which does not see how big they are, lets them pile
 * up to a gigabyte.
 */
function trace(ctx: CanvasPath, loops: readonly WashLoop[]): void {
  for (const { points } of loops) {
    ctx.moveTo(points[0]!, points[1]!);
    for (let k = 2; k < points.length; k += 2) ctx.lineTo(points[k]!, points[k + 1]!);
    ctx.closePath();
  }
}

/** The strip from a chain to the chain moved `d` px to its left, always wound the same way. */
function addStrip(ctx: CanvasPath, { pts, off }: Strip, d: number): void {
  const last = pts.length - 2;
  const near = (k: number): void => ctx.lineTo(pts[k]!, pts[k + 1]!);
  const far = (k: number): void => ctx.lineTo(pts[k]! + d * off[k]!, pts[k + 1]! + d * off[k + 1]!);
  const [there, back] = d > 0 ? [near, far] : [far, near];
  const from = d > 0 ? 0 : d;
  ctx.moveTo(pts[0]! + from * off[0]!, pts[1]! + from * off[1]!);
  for (let k = 2; k <= last; k += 2) there(k);
  for (let k = last; k >= 0; k -= 2) back(k);
  ctx.closePath();
}
