import type { World } from "../world/types";
import { firstCircles, haveMet, joinCircle, meet, peopledCircles, type Passing } from "./circles";
import { createSimState } from "./simulate";
import type { EventType, HistoryEvent } from "./types";

/** What has to have passed between the seats of the realms of an event, where that takes years. */
const TAKES: Partial<Record<EventType, Passing>> = {
  "war-declared": "war",
  "alliance-formed": "war",
  "vassal-sworn": "war",
  "soldiers-hired": "war",
};

/** Settlers bring their faith along, and a ruler theirs to colonies that the realm already has. */
const comesWithSettlers = ({ type, causes }: HistoryEvent): boolean =>
  type === "province-settled" ||
  causes.some((c) => c.kind === "condition" && c.code === "ruler-faith");

/** What the ground and the sky do to lands on both sides of a sea, whoever knows of whom. */
const OF_ITSELF: ReadonlySet<EventType> = new Set(["eruption", "famine", "flood", "earthquake"]);

/**
 * `not-met`: something passed on a planet between two lands before it could (`AFTER_MEETING`). Read
 * from the record alone: who lived where at the start, the first landings (`lands-met`) and the empty
 * lands that settlers took. No event but a disaster has places or realms in two lands that do not
 * know each other, and none meet twice; wars and alliances, marriages, settlers, faiths, inventions
 * and sicknesses each wait their time.
 */
export function checkMeetings(world: World, add: (code: string, message: string) => void): void {
  if (world.geography.mesh.kind === "flat") return;
  const h = world.society.history;
  const { settlements } = h;
  const start = h.snapshots[0]!;
  const state = createSimState(world.provinces.provinces.length, firstCircles(world));
  const ctx = { state };
  state.provincePeople.set(start.provincePeople);
  const lived = new Set(peopledCircles(ctx));
  const capital = [...start.realmCapital];
  const seat = (realm: number): number => settlements[capital[realm] ?? -1]?.province ?? -1;
  const circle = (province: number): number => state.circleOf[province]!;

  /** Per faith and per invention, a province of each circle that has it. */
  const faiths = new Map<number, Map<number, number>>();
  const inventions = new Map<number, Map<number, number>>();
  /** Notes that `what` is known at `province` now; false when it cannot have come there yet. */
  const reaches = (
    known: Map<number, Map<number, number>>,
    what: number,
    province: number,
    how: Passing,
    year: number,
  ): boolean => {
    const there = known.get(what) ?? new Map<number, number>();
    known.set(what, there);
    if (there.has(circle(province))) return true;
    const from = [...there.values()];
    there.set(circle(province), province);
    return from.length === 0 || from.some((p) => haveMet(ctx, p, province, how, year));
  };
  start.provinceReligion.forEach((faith, p) => {
    if (faith >= 0) reaches(faiths, faith, p, "goods", Infinity);
  });

  for (const e of h.events) {
    const bad = (what: string): void =>
      add("not-met", `${e.type} event ${e.id} (year ${e.year}) ${what}`);
    for (const f of e.effects) if (f.kind === "capital") capital[f.realm] = f.settlement;
    if (e.type === "lands-met") {
      const [from, to] = e.provinces as [number, number];
      if (haveMet(ctx, from, to, "goods", e.year)) bad("is of two lands that know each other");
      meet(ctx, from, to, e.year);
    } else if (e.type === "province-settled") {
      const [to, from] = e.provinces as [number, number];
      if (!lived.has(circle(to))) joinCircle(ctx, to, from);
      else if (!haveMet(ctx, from, to, "settlers", e.year)) bad(`settles in a land of others`);
    }
    const places = [
      e.province,
      ...e.provinces,
      ...e.settlements.map((s) => settlements[s]!.province),
      ...e.realms.map(seat),
    ].filter((p) => p >= 0);
    const strange = places.find((p) => !haveMet(ctx, places[0]!, p, "goods", e.year));
    if (strange !== undefined && !OF_ITSELF.has(e.type))
      bad(`is in provinces ${places[0]} and ${strange}`);
    const takes = TAKES[e.type];
    if (takes !== undefined && !haveMet(ctx, seat(e.realms[0]!), seat(e.realms[1]!), takes, e.year))
      bad(`is of realms ${e.realms.join(" and ")}`);
    for (const f of e.effects) {
      if (f.kind === "province-religion" && f.religion >= 0) {
        const how = comesWithSettlers(e) ? "settlers" : "faith";
        if (!reaches(faiths, f.religion, f.province, how, e.year))
          bad(`brings faith ${f.religion} to province ${f.province}`);
      } else if (f.kind === "innovation" && seat(f.realm) >= 0) {
        if (!reaches(inventions, f.innovation, seat(f.realm), "knowledge", e.year))
          bad(`brings invention ${f.innovation} to realm ${f.realm}`);
      }
    }
  }

  for (const m of h.marriages) {
    const [a, b] = [h.characters.get(m.husband)!, h.characters.get(m.wife)!];
    if (!haveMet(ctx, a.birthProvince, b.birthProvince, "marriage", m.year))
      add("not-met", `marriage ${m.id} (year ${m.year}) is of ${a.id} and ${b.id}`);
  }
  for (const e of h.epidemics) {
    const from = settlements[e.origin]!.province;
    const i = e.provinces.findIndex((p, k) => !haveMet(ctx, from, p, "sickness", e.infected[k]!));
    if (i >= 0)
      add("not-met", `epidemic ${e.id} reached province ${e.provinces[i]} in ${e.infected[i]}`);
  }
}
