import { RITES, askedOf } from "../history/asks";
import { GOODS } from "../history/goods";
import { INNOVATION } from "../history/innovations";
import type {
  Ask,
  EventType,
  History,
  LandmarkKind,
  QuarterKind,
  WallKind,
} from "../history/types";
import type { FlatWorld } from "../world/types";
import { span } from "./geometry";

/** Where a town lays its dead to rest: graves in rows, a place for the pyres, a tower for the birds, mounds. */
export type BurialGround = "graveyard" | "pyres" | "tower" | "mounds";

const GROUNDS: Partial<Record<Ask | "none", BurialGround>> = {
  burned: "pyres",
  birds: "tower",
  mounds: "mounds",
};

/** A faith held for fewer years than this leaves no burial ground. */
const SETTLED = 20;
/** Landmarks of which nothing is left to see once they are ruined. */
const PASSING: ReadonlySet<LandmarkKind> = new Set(["statue", "dike", "aqueduct"]);

/** Something that changed a settlement, in the year it did; `event` is what a click on it leads to, -1 for none. */
export type Act = { year: number; event: number } & (
  | { kind: "damage"; how: EventType; share: number }
  | { kind: "quarter"; quarter: QuarterKind; of: number; people: number }
  | { kind: "market" }
  /** `wider`: a new ring round the town, not better walls on the old line. */
  | { kind: "walls"; wall: WallKind; wider: boolean; landmark: number }
  /** Its last year, for a statue that was pulled down; another one stays when it is a ruin. */
  | { kind: "landmark"; landmark: number; until: number }
  /** A place of worship: 0 a village's, 1 a town's, 2 a city's. */
  | { kind: "temple"; religion: number; size: number }
  | { kind: "mill"; wind: boolean }
  | { kind: "graves"; epidemic: number }
  | { kind: "burial"; ground: BurialGround; religion: number }
  /** Masters who begin to work for the market, and what they make, by its place in `GOODS`. */
  | { kind: "craft"; good: number; until: number }
);

/** A road to a neighbour: used while both stand and nobody nearer to both does. */
export interface RoadUse {
  /** The settlement it leads to, and how far that is in km. */
  to: number;
  km: number;
  from: number;
  until: number;
}

/** What is known of one settlement, as far as its plan shows it. */
export interface TownRecord {
  id: number;
  founded: number;
  /** The first year it no longer stands; one past the present for a living one. */
  end: number;
  /** Its people in each year from the founding on, as `stateAt` has them. */
  people: Float32Array;
  /** In the order they happened. */
  acts: Act[];
  /** The nearest first. */
  roads: RoadUse[];
}

/** A settlement farther than this has no road of its own to it, km. */
const ROAD_REACH = 120;

/** The people of a settlement before and after something took some of them. */
interface Loss {
  year: number;
  before: number;
  after: number;
}

const losses = new WeakMap<History, Map<number, Loss[]>>();

/** What each settlement lost, in order. The log is long, so it is read for all of them at once. */
function lossesOf(history: History): ReadonlyMap<number, readonly Loss[]> {
  let all = losses.get(history);
  if (all !== undefined) return all;
  losses.set(history, (all = new Map()));
  for (const { year, effects } of history.events) {
    for (const f of effects) {
      if (f.kind !== "damage") continue;
      const loss = { year, before: f.before, after: f.after };
      const list = all.get(f.settlement);
      if (list === undefined) all.set(f.settlement, [loss]);
      else list.push(loss);
    }
  }
  return all;
}

/** The people of a settlement in every year from `from` to `to`: straight lines between snapshots, broken where it lost some. */
export function peopleOf(history: History, id: number, from: number, to: number): Float32Array {
  const { snapshots } = history;
  const lost = (lossesOf(history).get(id) ?? []).filter((l) => l.year >= from && l.year <= to);
  const out = new Float32Array(to - from + 1);
  const draw = (y0: number, p0: number, y1: number, p1: number): void => {
    for (let y = Math.max(y0, from); y <= Math.min(y1, to); y++)
      out[y - from] = y1 === y0 ? p1 : p0 + ((p1 - p0) * (y - y0)) / (y1 - y0);
  };
  for (let i = 0; i + 1 < snapshots.length; i++) {
    let year = snapshots[i]!.year;
    let people = snapshots[i]!.settlementPopulation[id] ?? 0;
    const next = snapshots[i + 1]!;
    if (next.year < from || year > to) continue;
    for (const l of lost) {
      if (l.year <= snapshots[i]!.year || l.year > next.year) continue;
      draw(year, people, l.year, l.before);
      year = l.year;
      people = l.after;
      if (year >= from && year <= to) out[year - from] = people;
    }
    if (year < next.year) draw(year, people, next.year, next.settlementPopulation[id] ?? 0);
    if (year >= from && year <= to) out[year - from] = people;
  }
  return out;
}

function roadsOf(world: FlatWorld, id: number, end: number): RoadUse[] {
  const h = world.society.history;
  const { mesh, landmassOf } = world.geography;
  const s = h.settlements[id]!;
  const endOf = (t: { abandoned: number }): number => (t.abandoned < 0 ? h.years + 1 : t.abandoned);
  const near = h.settlements
    .filter((t) => t.id !== id && landmassOf[t.cell] === landmassOf[s.cell])
    .map((t) => {
      const x = mesh.x[t.cell]! - mesh.x[s.cell]!;
      const y = mesh.y[t.cell]! - mesh.y[s.cell]!;
      return { t, x, y, km: span(x, y) };
    })
    .filter((o) => o.km > 0 && o.km < ROAD_REACH)
    .sort((a, b) => a.km - b.km || a.t.id - b.t.id);
  const out: RoadUse[] = [];
  for (const o of near) {
    const from = Math.max(o.t.founded, s.founded);
    let until = Math.min(endOf(o.t), end);
    for (const k of near) {
      if (k === o || k.km >= o.km || span(k.x - o.x, k.y - o.y) >= o.km) continue;
      if (endOf(k.t) > from) until = Math.min(until, Math.max(from, k.t.founded));
    }
    if (until > from + 5) out.push({ to: o.t.id, km: o.km, from, until });
  }
  return out;
}

/** Gathers what a settlement's plan is drawn from. */
export function recordOf(world: FlatWorld, id: number): TownRecord {
  const h = world.society.history;
  const s = h.settlements[id]!;
  const end = s.abandoned < 0 ? h.years + 1 : s.abandoned;
  const acts: Act[] = [];
  let faith = -1;
  let size = 0;
  let owner = -1;
  let founding = -1;
  let townSince = -1;
  /** Per realm, a bit for each invention it knows. */
  const known = new Map<number, number>();
  let mills = 0;
  const lastMarket = { year: -1 };
  const mill = (year: number): void => {
    if (year < s.founded || year >= end || owner < 0) return;
    const bits = known.get(owner) ?? 0;
    for (const [bit, id, wind] of [
      [1, INNOVATION.watermill, false],
      [2, INNOVATION.windmill, true],
    ] as const) {
      if ((mills & bit) !== 0 || (bits & (1 << id)) === 0) continue;
      mills |= bit;
      acts.push({ year: year + 8, event: -1, kind: "mill", wind });
    }
  };
  for (const e of h.events) {
    const { year } = e;
    if (year >= end) break;
    for (const f of e.effects) {
      switch (f.kind) {
        case "owner":
          if (f.province === s.province) {
            owner = f.realm;
            mill(year);
          }
          break;
        case "innovation":
          known.set(f.realm, (known.get(f.realm) ?? 0) | (1 << f.innovation));
          if (f.realm === owner) mill(year);
          break;
        case "province-religion":
          if (f.province !== s.province || f.religion === faith) break;
          faith = f.religion;
          if (year >= s.founded && faith >= 0)
            acts.push({ year: year + 3, event: e.id, kind: "temple", religion: faith, size });
          break;
        case "settlement-alive":
          if (f.settlement === id && f.alive) founding = e.id;
          break;
        case "settlement-role":
          if (f.settlement === id && f.role >= 1 && townSince < 0) townSince = year;
          if (f.settlement !== id || f.role <= size) break;
          size = f.role;
          if (year > s.founded && faith >= 0)
            acts.push({ year: year + 6, event: e.id, kind: "temple", religion: faith, size });
          break;
        case "damage":
          if (f.settlement === id)
            acts.push({ year, event: e.id, kind: "damage", how: e.type, share: f.share });
          break;
        case "quarter":
          if (f.settlement === id) {
            const { quarter, of } = f;
            acts.push({
              year,
              event: e.id,
              kind: "quarter",
              quarter,
              of,
              people: e.peoples[0] ?? -1,
            });
          }
          break;
        case "market":
          if (f.settlement === id && lastMarket.year < 0) {
            lastMarket.year = year;
            acts.push({ year, event: e.id, kind: "market" });
          }
          break;
        case "walls":
          if (f.settlement === id)
            acts.push({
              year,
              event: e.id,
              kind: "walls",
              wall: f.wall,
              wider: !f.replaces,
              landmark: -1,
            });
          break;
        case "craft": {
          const c = h.crafts[f.craft]!;
          if (e.type === "craft-begun" && c.settlement === id)
            acts.push({
              year,
              event: e.id,
              kind: "craft",
              good: GOODS.indexOf(c.good),
              until: c.until < 0 ? end : c.until,
            });
          break;
        }
        default:
          break;
      }
    }
    if (e.type === "landmark-begun") {
      const l = h.landmarks[e.subjects[0]!.id]!;
      if (l.settlement !== id) continue;
      const until = PASSING.has(l.kind) && l.ruined >= 0 ? l.ruined : end;
      if (l.kind !== "walls" && until > year)
        acts.push({ year, event: e.id, kind: "landmark", landmark: l.id, until });
      else if (l.kind === "walls" && l.built >= 0)
        acts.push({
          year: l.built,
          event: e.id,
          kind: "walls",
          wall: "stone",
          wider: true,
          landmark: l.id,
        });
    }
  }
  for (const p of h.epidemics) {
    const i = p.kind === "great" ? p.provinces.indexOf(s.province) : -1;
    if (i < 0 || p.infected[i]! < s.founded || p.infected[i]! >= end) continue;
    acts.push({ year: p.infected[i]!, event: -1, kind: "graves", epidemic: p.id });
  }
  // Once it is a town, it has a place for its dead outside the houses, as its faith asks. A new
  // faith with other ways has one of its own, and the old one stays.
  let ground: BurialGround | undefined;
  if (townSince >= 0)
    for (const { from, until, event, religion, asks } of askedOf(h, s.province, townSince, end)) {
      const rite = asks.find((a) => RITES.includes(a));
      const next = GROUNDS[rite ?? "none"] ?? "graveyard";
      if (next === ground || until - from < SETTLED) continue;
      ground = next;
      acts.push({ year: from + 4, event, kind: "burial", ground, religion });
    }
  const first = h.snapshots.find((n) => n.year >= s.founded) ?? h.snapshots.at(-1)!;
  const religion = first.provinceReligion[s.province] ?? -1;
  if (religion >= 0)
    acts.push({ year: s.founded + 2, event: founding, kind: "temple", religion, size: 0 });
  const kept = acts.filter((a) => a.year < end);
  kept.sort((a, b) => a.year - b.year || a.event - b.event);
  return {
    id,
    founded: s.founded,
    end,
    people: peopleOf(h, id, s.founded, Math.min(end, h.years + 1) - 1),
    acts: kept,
    roads: roadsOf(world, id, end),
  };
}
