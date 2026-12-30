/**
 * What strikes whole countries, seldom: droughts in dry lands, great winters in cold ones, and the
 * eruptions of volcanoes.
 */
import { kmApart } from "../geometry/place";
import type { Prng } from "../rng/prng";
import { nameVolcano } from "./features";
import { strikePlace } from "./places";
import { strikeLands } from "./scale";
import { buryPlace, livingSettlements, type SettlementIndex } from "./settlements";
import type { HistorySystem, SimContext } from "./simulate";
import type { Cause, Effect } from "./types";

export const DISASTER_RULES = {
  drought: {
    /** A land is dry with less rain a year than this, mm, and so much more for each degree of its mean. */
    rain: 210,
    perDegree: 30,
    /** By landmass and its dry provinces that are lived in (`Blows`). */
    yearly: 1 / 110,
    enough: 10,
    /** How far it reaches, km, how long it lasts, and the share of the people it costs in all. */
    reach: 450,
    years: [2, 7],
    lost: [0.08, 0.28],
  },
  winter: {
    /** A land is cold with a yearly mean of this or less, °C. */
    cold: 5,
    /** In lands that know each other, by their cold provinces that are lived in (`Blows`). */
    yearly: 1 / 110,
    enough: 10,
    reach: 700,
    lost: [0.05, 0.15],
    /** Herders lose their beasts as well: times this. */
    herders: 1.6,
  },
  eruption: {
    /** Yearly chance of each volcano. Most eruptions are weak: a force of `least` to 1. */
    yearly: 1 / 300,
    least: 0.15,
    /** How far the strongest destroys places, and how far its ash spoils the harvest, km. */
    buries: 90,
    ash: 600,
    /** The people gone for each house destroyed, and the share from which a place is given up. */
    cost: 0.7,
    gone: 0.85,
    /** The share of the people who starve right below the strongest; less farther off. */
    hunger: 0.35,
  },
  /** Losses of so many people make a disaster notable. */
  notable: 20_000,
} as const;

/** The most places an eruption names. */
const NAMED_PLACES = 3;

/** Per province, the mean over its cells: mm of rain a year and degrees Celsius. */
interface Lands {
  rain: Float64Array;
  warmth: Float64Array;
}

function landsOf(ctx: SimContext): Lands {
  const { precipitation, temperature } = ctx.world.geography;
  const { provinces } = ctx.world.provinces;
  const mean = (of: Float32Array): Float64Array =>
    Float64Array.from(provinces, (p) => p.cells.reduce((a, c) => a + of[c]!, 0) / p.cells.length);
  return { rain: mean(precipitation), warmth: mean(temperature) };
}

/** Whether a land with this much rain and warmth knows droughts. */
export const isDry = (rain: number, warmth: number): boolean =>
  rain < DISASTER_RULES.drought.rain + DISASTER_RULES.drought.perDegree * Math.max(0, warmth);

/**
 * The disasters, every year. A drought begins on a landmass with dry lands (`isDry`) that are lived
 * in with a chance of 1/110 (on a planet once for each 100 of them, `scale.ts`): around one of them
 * every dry province within 450 km loses 8 to 28 % of its people over 2 to 7 years (`drought`). A
 * great winter, as seldom in the cold lands of a world or of a circle (`circles.ts`), kills 5 to 15 % of the people of the cold
 * provinces within 700 km, and 8 to 24 % of herders (`great-winter`). Each volcano erupts about once
 * in 300 years, mostly weakly: it destroys places near it (`damage`), the nearest for good
 * (`settlement-abandoned`), and its ash spoils harvests as far as 600 km away (a `famine` it caused);
 * one that nobody is near enough to suffer from is not told. Whoever goes hungry may leave, raid or
 * gather into a horde (`hungerAt`). Draws come from `ctx.rng("disasters")`. Build one per run.
 */
export function createDisastersSystem(index: SettlementIndex): HistorySystem {
  const R = DISASTER_RULES;
  let lands: Lands | undefined;
  /** The droughts that go on: until when, and who dies in each of their years. */
  let droughts: { until: number; dying: { province: number; people: number }[] }[] = [];

  const kmFrom = (ctx: SimContext, from: number): ((cell: number) => number) => {
    const { mesh } = ctx.world.geography;
    return (cell) => kmApart(mesh, cell, from);
  };
  const seat = (ctx: SimContext, p: number): number => ctx.world.provinces.provinces[p]!.seat;
  /** Those of `provinces` on the same side of the sea whose seats lie within `reach` km of that of `centre`. */
  const around = (
    ctx: SimContext,
    provinces: readonly number[],
    centre: number,
    reach: number,
  ): number[] => {
    const km = kmFrom(ctx, seat(ctx, centre));
    const { circleOf } = ctx.state;
    return provinces.filter((p) => circleOf[p] === circleOf[centre] && km(seat(ctx, p)) <= reach);
  };
  const take = (ctx: SimContext, p: number, people: number): void => {
    const { provincePopulation } = ctx.state;
    provincePopulation[p] = Math.max(1, provincePopulation[p]! - people);
  };

  /** Logs that these provinces went hungry around the first of them. */
  const tell = (
    ctx: SimContext,
    year: number,
    type: "drought" | "great-winter" | "famine",
    centre: number,
    hit: readonly number[],
    lost: number,
    years: number,
    causes: Cause[],
  ): void => {
    const peoples = new Set(hit.map((p) => ctx.state.provincePeople[p]!));
    ctx.log.add({
      year,
      type,
      province: centre,
      cell: seat(ctx, centre),
      realms: [],
      peoples: [...peoples].sort((a, b) => a - b),
      settlements: [],
      wars: [],
      provinces: [...hit],
      causes,
      effects: type === "famine" ? [] : [{ kind: "hunger", years, lost }],
      notable: lost >= R.notable,
    });
  };
  const about = (
    ctx: SimContext,
    code: "dry-land" | "cold-land",
    p: number,
    value: number,
  ): Cause => ({
    kind: "condition",
    code,
    province: p,
    realm: -1,
    people: ctx.state.provincePeople[p]!,
    value,
  });

  const drought = (
    ctx: SimContext,
    rng: Prng,
    year: number,
    dry: readonly number[],
  ): readonly number[] => {
    const D = R.drought;
    const centre = rng.pick(dry);
    const hit = around(ctx, dry, centre, D.reach);
    const left = ctx.society.history.years - year + 1;
    const years = Math.min(left, rng.int(D.years[0], D.years[1]));
    let lost = 0;
    const dying = hit.map((province) => {
      const share = rng.range(D.lost[0], D.lost[1]);
      const people = Math.round((ctx.state.provincePopulation[province]! * share) / years);
      lost += people * years;
      return { province, people };
    });
    for (const d of dying) take(ctx, d.province, d.people);
    if (years > 1) droughts.push({ until: year + years - 1, dying });
    const rain = Math.round(lands!.rain[centre]!);
    tell(ctx, year, "drought", centre, hit, lost, years, [about(ctx, "dry-land", centre, rain)]);
    return hit;
  };

  const winter = (
    ctx: SimContext,
    rng: Prng,
    year: number,
    cold: readonly number[],
  ): readonly number[] => {
    const W = R.winter;
    const { state, society } = ctx;
    const centre = rng.pick(cold);
    const hit = around(ctx, cold, centre, W.reach);
    let lost = 0;
    for (const p of hit) {
      const herds = society.peoples[state.provincePeople[p]!]!.culture.subsistence === "herding";
      const share = rng.range(W.lost[0], W.lost[1]) * (herds ? W.herders : 1);
      const people = Math.round(state.provincePopulation[p]! * share);
      take(ctx, p, people);
      lost += people;
    }
    const mean = Math.round(lands!.warmth[centre]!);
    tell(ctx, year, "great-winter", centre, hit, lost, 1, [about(ctx, "cold-land", centre, mean)]);
    return hit;
  };

  const eruption = (ctx: SimContext, rng: Prng, year: number, volcano: number): void => {
    const E = R.eruption;
    const { state, society, world } = ctx;
    const cell = world.geography.volcanoes[volcano]!;
    const u = rng.next();
    const force = E.least + (1 - E.least) * u * u;
    const km = kmFrom(ctx, cell);

    const starving: { province: number; people: number; km: number }[] = [];
    for (let p = 0; p < state.provincePeople.length; p++) {
      if (state.provincePeople[p]! < 0) continue;
      const far = km(seat(ctx, p));
      const share = E.hunger * force * (1 - far / (E.ash * force));
      const people = Math.round(state.provincePopulation[p]! * share);
      if (share >= 0.02 && people > 0) starving.push({ province: p, people, km: far });
    }
    if (starving.length === 0) return;
    starving.sort((a, b) => a.km - b.km || a.province - b.province);
    nameVolcano(ctx, volcano, year, state.provincePeople[starving[0]!.province]!);

    const struck: { id: number; share: number }[] = [];
    for (const { province } of starving) {
      for (const id of livingSettlements(ctx, index, province)) {
        const near = 1 - km(society.history.settlements[id]!.cell) / (E.buries * force);
        const share = Math.min(1, near * (0.6 + force));
        if (share >= 0.08) struck.push({ id, share });
      }
    }
    struck.sort((a, b) => b.share - a.share || a.id - b.id);
    const damage = struck.flatMap((s) => strikePlace(ctx, index, s.id, s.share, E.cost) ?? []);
    const effects: Effect[] = [...damage, { kind: "eruption", ash: Math.round(E.ash * force) }];
    const province = world.provinces.provinceOf[cell]!;
    const owner = state.provinceOwner[province]!;
    const lost = starving.reduce((sum, s) => sum + s.people, 0);
    const event = ctx.log.add({
      year,
      type: "eruption",
      province,
      cell,
      realms: owner >= 0 ? [owner] : [],
      peoples: [],
      settlements: damage.slice(0, NAMED_PLACES).map((d) => d.settlement),
      wars: [],
      provinces: [
        ...new Set([
          province,
          ...damage.map((d) => society.history.settlements[d.settlement]!.province),
        ]),
      ],
      causes: [
        {
          kind: "condition",
          code: "sinking-plate",
          province,
          realm: -1,
          people: -1,
          value: volcano,
        },
      ],
      effects,
      notable: damage.length > 0 || lost >= R.notable,
      subjects: [{ kind: "volcano", id: volcano }],
    });
    for (const d of damage) index.struck[d.settlement] = event;
    for (const d of damage) if (d.share >= E.gone) buryPlace(ctx, index, d.settlement, year, event);

    for (const s of starving) take(ctx, s.province, s.people);
    const worst = starving[0]!.province;
    const hungry = starving.map((s) => s.province);
    tell(ctx, year, "famine", worst, hungry, lost, 1, [
      { kind: "event", event },
      {
        kind: "condition",
        code: "bad-harvest",
        province: worst,
        realm: -1,
        people: state.provincePeople[worst]!,
        value: lost,
      },
    ]);
  };

  return {
    name: "disasters",
    every: 1,
    step(ctx, year) {
      const rng = ctx.rng("disasters");
      const { state, world } = ctx;
      lands ??= landsOf(ctx);

      const thirsty = new Set<number>();
      for (const d of droughts) {
        if (d.until < year) continue;
        for (const x of d.dying) {
          thirsty.add(x.province);
          take(ctx, x.province, x.people);
        }
      }
      droughts = droughts.filter((d) => d.until > year);

      const dry: number[][] = world.geography.landmasses.map(() => []);
      const cold: number[][] = state.metSince.map(() => []);
      for (let p = 0; p < state.provincePeople.length; p++) {
        if (state.provincePeople[p]! < 0) continue;
        const [rain, warmth] = [lands.rain[p]!, lands.warmth[p]!];
        if (warmth <= R.winter.cold) cold[state.circleOf[p]!]!.push(p);
        if (isDry(rain, warmth) && !thirsty.has(p))
          dry[world.provinces.provinces[p]!.landmass]!.push(p);
      }
      for (const list of dry)
        strikeLands(world, rng, list, R.drought, (left) => drought(ctx, rng, year, left));
      for (const list of cold)
        strikeLands(world, rng, list, R.winter, (left) => winter(ctx, rng, year, left));
      for (let v = 0; v < world.geography.volcanoes.length; v++) {
        if (rng.chance(R.eruption.yearly)) eruption(ctx, rng, year, v);
      }
    },
  };
}
