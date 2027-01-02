import type { QuarterKind, WallKind } from "../history/types";
import { spotsOf } from "../lines/spots";
import { watersOf, type Waters } from "../lines/waters";
import type { Way } from "../peoples/ways";
import type { Prng } from "../rng/prng";
import { createStreams } from "../rng/streams";
import type { FlatWorld } from "../world/types";
import { farmedReach, fieldsOf, treesOf, type Field } from "./country";
import { cropsIn, cropsOf, type Crop } from "./crops";
import { Buckets, clamp, mix, span, type Point } from "./geometry";
import { groundOf } from "./ground";
import { habitsOf, homeBiomes, type Habits, type Roof } from "./habits";
import { goThroughYears, housesFor } from "./life";
import { recordOf } from "./record";
import { quaysOf, type Quay } from "./quays";
import { unit, type River } from "./rivers";
import { layRoads } from "./roads";
import { quarters, rounded } from "./rounded";
import { STEP, Town, type Site, type SiteKind, type StreetKind } from "./town";

/** How the houses of one quarter look. */
export interface Manner {
  people: number;
  gap: number;
  setback: number;
  aspect: number;
  gable: boolean;
  court: number;
  round: number;
  facing: number;
  roof: Roof;
  /** 1 where houses are farms, 0 in a town. */
  farm: number;
  /** What its people live by, which tells what a home of theirs looks like. */
  way: Way;
}

/** A building that is not a house: what it is, in which years, and what a click on it leads to. */
export interface Work {
  kind: Exclude<SiteKind, "place">;
  at: Point;
  dir: Point;
  long: number;
  wide: number;
  from: number;
  to: number;
  event: number;
  /** The landmark, the religion (a temple) or the epidemic (a burial ground) it is of; what a workshop makes, by its place in `GOODS`; -1. */
  of: number;
  /** For a temple 0 to 2: a village's, a town's, a city's. For an aqueduct the metres its arches run, the way it faces. */
  size: number;
}

/** One settlement in all its years: whatever stands in a year is filtered from it. */
export interface Plan {
  settlement: number;
  founded: number;
  /** The first year it no longer stands. */
  end: number;
  /** Where the middle of the plan lies on the map, metres from its corner. */
  at: Point;
  /** Metres from there to each edge, and the place's own middle. */
  half: number;
  core: Point;
  ground: {
    cells: number;
    /** At each corner of the cells, in quarters of a metre: how high it lies. */
    high: Int16Array;
    /** And how far out in the sea, 300 m at most; land is below 0. */
    sea: Int16Array;
    shore: boolean;
    rivers: River[];
    biome: number;
  };
  roads: { to: number; from: number; until: number; line: Point[] }[];
  /** Each leaves another street at a point of its line; -1 for the roads that lead out. */
  streets: { kind: StreetKind; width: number; line: Point[]; from: number; at: number }[];
  places: { polygon: Point[]; from: number; event: number; market: number; marketYear: number }[];
  manners: Manner[];
  /** Per plot: the middle of its front, the way along it (turned so that it lies on the left), front, depth. */
  lots: Float32Array;
  /** Per plot, its quarter's manner, its street and the point of it, and a number for whatever is left to chance. */
  lotManner: Uint8Array;
  lotStreet: Uint16Array;
  lotAt: Uint16Array;
  lotPick: Uint32Array;
  /** Per house: its plot, the first year it stood and the first it no longer did, and the event that ended it. */
  houseLot: Uint16Array;
  houseFrom: Uint16Array;
  houseTo: Uint16Array;
  houseEnd: Int32Array;
  works: Work[];
  quays: Quay[];
  walls: {
    polygon: Point[];
    gates: { at: Point; dir: Point; to: number; from: number }[];
    phases: { wall: WallKind; year: number; event: number }[];
    until: number;
    landmark: number;
  }[];
  quarters: {
    kind: QuarterKind;
    at: Point;
    reach: number;
    year: number;
    event: number;
    of: number;
    people: number;
    /** Its entry in `manners`. */
    manner: number;
  }[];
  fields: Field[];
  /** Per field, the year the place grew over it. */
  fieldUntil: Uint16Array;
  /** What grows there for others to buy, and per field which of them: 1 + its place, 0 for food. */
  crops: Crop[];
  fieldCrop: Uint8Array;
  strip: number;
  hedge: number;
  /** The land worked for each of its people, against what farmers need. */
  acre: number;
  /** Per tree: x and y, the field it stands in (-1), and the year something was built there. */
  trees: Float32Array;
  treeField: Int32Array;
  treeUntil: Uint16Array;
  /** Per year from the founding: people, and how far out the land is worked. */
  people: Float32Array;
}

const NEVER = 65535;

/** A settlement's own way with the habits of its people: no two villages of one people are built alike. */
function own(habits: Habits, rng: Prng): Habits {
  const near = (v: number, by: number): number => clamp(v + rng.range(-by, by), 0, 1);
  const some = (v: number, by: number): number => v * rng.range(1 - by, 1 + by);
  return {
    ...habits,
    regular: near(habits.regular, 0.18),
    ring: near(habits.ring, 0.3),
    axis: near(habits.axis, 0.32),
    scatter: near(habits.scatter, 0.3),
    alley: near(habits.alley, 0.2),
    block: some(habits.block, 0.25),
    side: some(habits.side, 0.4),
    depth: some(habits.depth, 0.2),
    front: some(habits.front, 0.15),
    open: rng.chance(0.16) ? 0 : some(habits.open || (rng.chance(0.3) ? 24 : 0), 0.4),
    openLong: Math.max(1, some(habits.openLong, 0.45)),
    openRound: near(habits.openRound, 0.35),
    temple: near(habits.temple, 0.4),
    parcel: some(habits.parcel, 0.3),
    lot: Math.max(1, some(habits.lot, 0.3)),
    wind: near(habits.wind, 0.3),
    jitter: clamp(some(habits.jitter, 0.3), 0.05, 1),
    radial: rng.chance(0.14) ? !habits.radial : habits.radial,
    orchard: near(habits.orchard, 0.3),
  };
}

/**
 * Draws up the plan of a settlement from its record: the same world gives the same plan everywhere.
 * It lies on the shores and rivers of the map (`waters`), which take a while to make: whoever has
 * them, or wants several plans, hands them over. On a sheet of a planet `homes` are the planet's
 * (`homeBiomes`), since a people may come from elsewhere.
 */
export function createPlan(
  world: FlatWorld,
  id: number,
  waters: Waters = watersOf(world.geography),
  homes: Uint8Array = homeBiomes(world),
): Plan {
  const h = world.society.history;
  const s = h.settlements[id]!;
  const record = recordOf(world, id);
  const streams = createStreams(`${world.settings.seed}/plan/${id}`);
  const need = Uint16Array.from(record.people, (p) => housesFor(p));
  const peak = new Uint16Array(need.length);
  let most = 0;
  need.forEach((n, i) => {
    most = Math.max(most, n);
    peak[i] = most;
  });
  const byPeople = new Map<number, Habits>();
  const habitsFor = (people: number): Habits => {
    let known = byPeople.get(people);
    if (known === undefined) {
      known = own(habitsOf(world, people, homes), streams(`habits-${people}`));
      byPeople.set(people, known);
    }
    return known;
  };
  const habits = habitsFor(s.people);
  const crowd = Math.sqrt(clamp((most - 350) / 5000, 0, 1));
  const rural = clamp(1 - (most - 90) / 420, 0, 1);
  const plot =
    habits.front *
    (1 + 0.55 * rural) *
    (1 - 0.36 * crowd) *
    (habits.depth * (1 + 0.35 * rural) * (1 - 0.42 * crowd) + 6) *
    (1.45 + habits.scatter * rural * 2);
  const radius = Math.sqrt((most * plot) / 3.14) * 1.3 + 60;
  const reach = clamp(radius * 1.75 + 480, 700, 5600);
  const gloss = h.settlements[id]!.names[0]!;
  const named = world.society.names[gloss.nameId]!.concepts;
  const wetName = named.some((c) =>
    ["brook", "stream", "water", "ford", "bridge", "spring", "river"].includes(c),
  );
  const brook = wetName || streams("brook").chance(0.32);
  // The place and its neighbours stand where the map has them, and its roads lead there.
  const cellOf = (settlement: number): number => h.settlements[settlement]!.cell;
  const spots = spotsOf(
    world.geography,
    waters,
    [id, ...record.roads.map((r) => r.to)].map(cellOf),
  );
  const spot = spots.get(s.cell)!;
  const ground = groundOf(world, waters, spot, s, reach, streams, brook, habits.way === "hills");
  const { half } = ground;
  const uses = record.roads.map((road) => {
    const there = spots.get(cellOf(road.to))!;
    return { ...road, way: unit(there.x - spot.x, there.y - spot.y) };
  });
  const roads = layRoads(ground, uses, streams("roads"));
  const town = new Town({
    ground,
    roads,
    habits,
    people: s.people,
    founded: s.founded,
    event: -1,
    most,
    streams,
    habitsOf: habitsFor,
    landmarkKind: (l) => h.landmarks[l]!.kind,
  });
  // A town that grew and changed its faith in one year built once: the later of the two.
  const temples = record.acts
    .filter((a) => a.kind === "temple")
    .filter((a, i, all) => all[i + 1]?.year !== a.year);
  if (temples.length > 0)
    town.worship(temples[0]!.year, temples[0]!.event, Math.max(...temples.map((t) => t.size)));
  for (const act of record.acts) {
    if (act.kind === "damage" || act.kind === "temple") continue;
    town.take(act, peak[Math.min(peak.length - 1, Math.max(0, act.year - s.founded))]!);
  }
  town.growTo(most);
  const houses = goThroughYears(town, record, need, ground, streams("life"));

  // Only the plots that ever held a house are kept.
  const index = new Map<number, number>();
  for (const house of houses) if (!index.has(house.lot)) index.set(house.lot, index.size);
  const pick = streams("picks");
  const lots = new Float32Array(index.size * 6);
  const lotManner = new Uint8Array(index.size);
  const lotStreet = new Uint16Array(index.size);
  const lotAt = new Uint16Array(index.size);
  const lotPick = new Uint32Array(index.size);
  for (const [from, to] of index) {
    const l = town.lots[from]!;
    lots.set([l.x, l.y, l.ux * l.side, l.uy * l.side, l.front, l.depth], to * 6);
    lotManner[to] = l.heart;
    lotStreet[to] = l.street;
    // The last house of a street takes it to its end.
    const { last } = town.streets[l.street]!;
    lotAt[to] = l.at + 6 >= last ? last : l.at + 1;
    lotPick[to] = pick.nextU32();
  }

  // Fields end where the place grew over them; trees where something was built.
  // Seafarers far from the sea live as farmers do.
  const acre = habits.way === "fishing" && !ground.shore ? 1 : habits.acre;
  const farthest = farmedReach(Math.max(...record.people), acre);
  const fields = fieldsOf(ground, habits, town.hearts[0]!.dir, farthest, streams);
  const crops = cropsOf(world, id, record.end, habits.way);
  const built = new Buckets<{ x: number; y: number; r: number; from: number }>(40, half);
  let widest = 60;
  const seen = new Set<number>();
  for (const house of houses) {
    if (seen.has(house.lot)) continue;
    seen.add(house.lot);
    const l = town.lots[house.lot]!;
    built.add(l.mx, l.my, { x: l.mx, y: l.my, r: l.r, from: house.from });
    widest = Math.max(widest, span(l.mx - ground.core[0], l.my - ground.core[1]) + l.r);
  }
  for (const site of town.sites) {
    const { at, long, from } = site;
    built.add(at[0], at[1], { x: at[0], y: at[1], r: long * 0.8, from });
  }
  let grown = widest;
  for (const { polygon, phases } of town.rings)
    polygon.forEach((a, i) => {
      const b = polygon[(i + 1) % polygon.length]!;
      const n = Math.ceil(span(b[0] - a[0], b[1] - a[1]) / 15);
      for (let k = 0; k < n; k++) {
        const [x, y] = [mix(a[0], b[0], k / n), mix(a[1], b[1], k / n)];
        built.add(x, y, { x, y, r: 9, from: phases[0]!.year });
        grown = Math.max(grown, span(x - ground.core[0], y - ground.core[1]));
      }
    });
  const firstBuilt = (x: number, y: number, margin: number): number => {
    let year = NEVER;
    built.each(x, y, 90, (b) => {
      if (b.from < year && span(b.x - x, b.y - y) < b.r + margin) year = b.from;
    });
    return year;
  };
  const fieldUntil = Uint16Array.from(fields, ({ corners }) => {
    const [a, b, c, d] = corners as [Point, Point, Point, Point];
    const { core } = ground;
    let year = NEVER;
    if (corners.every(([x, y]) => span(x - core[0], y - core[1]) > grown + 250)) return year;
    // Looked for all over the field, so that not even its corner lies under a house.
    const long = Math.max(span(b[0] - a[0], b[1] - a[1]), span(c[0] - d[0], c[1] - d[1]));
    const wide = Math.max(span(d[0] - a[0], d[1] - a[1]), span(c[0] - b[0], c[1] - b[1]));
    const [n, m] = [Math.ceil(long / 22), Math.ceil(wide / 22)];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const [u, v] = [(i + 0.5) / n, (j + 0.5) / m];
        const x = mix(mix(a[0], b[0], u), mix(d[0], c[0], u), v);
        const y = mix(mix(a[1], b[1], u), mix(d[1], c[1], u), v);
        year = Math.min(year, firstBuilt(x, y, 4));
      }
    return year;
  });
  const paved = new Buckets<Point>(24, half);
  for (const r of roads)
    for (let i = 1; i < r.line.length; i++) {
      const [ax, ay] = r.line[i - 1]!;
      const [bx, by] = r.line[i]!;
      const n = Math.max(1, Math.ceil(span(bx - ax, by - ay) / STEP));
      for (let k = 0; k < n; k++)
        paved.add(mix(ax, bx, k / n), mix(ay, by, k / n), [mix(ax, bx, k / n), mix(ay, by, k / n)]);
    }
  const view = Math.min(half, widest * 1.6 + 260);
  const trees = treesOf(ground, fields, view, (x, y) =>
    paved.some(x, y, 9, (p) => span(p[0] - x, p[1] - y) < 9),
  );

  const quays = quaysOf(
    ground,
    s.founded,
    record.people,
    town.hearts.filter((h) => h.act?.quarter === "harbour"),
    streams("quays"),
  );
  // Where ships come to lie at a quay, that takes the place of the dike.
  const quayed = ({ at: [x, y], long }: Site): number =>
    Math.min(
      ...quays
        .filter((q) => q.line.some((p) => span(p[0] - x, p[1] - y) < long))
        .map((q) => q.from),
    );
  const works: Work[] = [];
  for (const site of town.sites) {
    if (site.kind === "place") continue;
    const { kind, at, dir, wide, from, event, of } = site;
    const to = Math.min(site.until ?? record.end, kind === "dike" ? quayed(site) : Infinity);
    if (to <= from) continue;
    const base = { at, dir, to };
    if (kind !== "temple" || of >= 0) {
      const across = 2 * (site.long - 2);
      works.push({
        kind,
        ...base,
        long: Math.sqrt(Math.max(1, across * across - wide * wide)),
        wide,
        from,
        event,
        of,
        size: site.arches ?? 2,
      });
      continue;
    }
    temples.forEach((t, i) => {
      const [long, across] = [
        [15, 9],
        [31, 15],
        [66, 27],
      ][t.size]!;
      works.push({
        kind,
        ...base,
        long: long!,
        wide: across!,
        from: t.year,
        to: temples[i + 1]?.year ?? record.end,
        event: t.event,
        of: t.religion,
        size: t.size,
      });
    });
  }
  return rounded({
    settlement: id,
    founded: s.founded,
    end: record.end,
    at: [ground.at[0] * 1000, ground.at[1] * 1000],
    half,
    core: ground.core,
    ground: {
      cells: ground.cells,
      high: quarters(ground.high, 8000),
      sea: quarters(ground.sea, 300),
      shore: ground.shore,
      rivers: ground.rivers,
      biome: ground.biome,
    },
    roads: roads.map(({ to, from, until, line }) => ({ to, from, until, line })),
    streets: town.streets.map(({ kind, width, line, from, at }) => ({
      kind,
      width,
      line,
      from,
      at,
    })),
    places: town.sites
      .filter((x) => x.kind === "place")
      .map((x) => ({
        polygon: x.polygon,
        from: x.from,
        event: x.event,
        market: x.market?.event ?? -1,
        marketYear: x.market?.year ?? NEVER,
      })),
    manners: town.hearts.map((x) => ({
      people: x.people,
      gap: x.gap,
      setback: x.habits.setback * (1 - crowd),
      aspect: x.habits.aspect,
      gable: x.habits.gable,
      court: x.habits.court,
      round: x.habits.round,
      facing: x.habits.facing,
      roof: x.habits.roof,
      farm: rural,
      way: x.habits.way,
    })),
    lots,
    lotManner,
    lotStreet,
    lotAt,
    lotPick,
    houseLot: Uint16Array.from(houses, (x) => index.get(x.lot)!),
    houseFrom: Uint16Array.from(houses, (x) => x.from),
    houseTo: Uint16Array.from(houses, (x) => x.to),
    houseEnd: Int32Array.from(houses, (x) => x.end),
    works,
    quays,
    walls: town.rings.map((r) => ({
      polygon: r.polygon,
      gates: r.gates.map((g) => {
        // The gate is named after the neighbour whose road it lets out.
        let to = -1;
        let from: number = NEVER;
        for (const road of roads) {
          if (road.until <= r.phases[0]!.year) continue;
          if (
            road.line.some((p) => span(p[0] - g.at[0], p[1] - g.at[1]) < 26) &&
            road.from < from
          ) {
            to = road.to;
            from = road.from;
          }
        }
        return {
          at: g.at,
          dir: g.dir,
          to,
          from: Math.max(from === NEVER ? 0 : from, r.phases[0]!.year),
        };
      }),
      phases: r.phases,
      until: Math.min(r.until, record.end),
      landmark: r.landmark,
    })),
    quarters: town.hearts.flatMap((x, manner) =>
      x.act === null
        ? []
        : [
            {
              kind: x.act.quarter,
              at: x.at,
              reach: x.reach,
              year: x.year,
              event: x.event,
              of: x.act.of,
              people: x.act.people,
              manner,
            },
          ],
    ),
    fields,
    fieldUntil,
    crops: crops.map(({ kind, from, until }) => ({ kind, from, until })),
    fieldCrop: cropsIn(ground, fields, crops),
    strip: habits.strip,
    hedge: habits.hedge,
    acre,
    trees: Float32Array.from(trees.flatMap((t) => [t.x, t.y])),
    treeField: Int32Array.from(trees, (t) => t.field),
    treeUntil: Uint16Array.from(trees, (t) => firstBuilt(t.x, t.y, 5)),
    people: record.people,
  });
}

/** Years a street stays to be seen after its last house has gone. */
const FADING = 30;

/** Per street, how many points of its line are in use in a year: as far as its last house, or the last street that leaves it. */
export function streetsIn(plan: Plan, year: number): Uint16Array {
  const used = new Uint16Array(plan.streets.length);
  if (year < plan.founded || year >= plan.end + 2 * FADING) return used;
  const now = Math.min(year, plan.end - 1);
  for (let i = 0; i < plan.houseLot.length; i++) {
    if (plan.houseFrom[i]! > now || plan.houseTo[i]! + FADING <= now) continue;
    const lot = plan.houseLot[i]!;
    const street = plan.lotStreet[lot]!;
    used[street] = Math.max(used[street]!, plan.lotAt[lot]! + 1);
  }
  // A street leaves an older one, so going backwards reaches each after all that leave it.
  for (let i = used.length - 1; i >= 0; i--) {
    const { from, at } = plan.streets[i]!;
    if (used[i]! > 0 && from >= 0) used[from] = Math.max(used[from]!, at + 1);
  }
  return used;
}

/** How far out the land is worked in a year. */
export function farmedIn(plan: Plan, year: number): number {
  const people = plan.people[clamp(year - plan.founded, 0, plan.people.length - 1)] ?? 0;
  return year < plan.founded || year >= plan.end ? 0 : farmedReach(people, plan.acre);
}
