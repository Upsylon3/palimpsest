import type { World } from "../world/types";
import { firstCircles, haveMet, joinCircle, meet, peopledCircles, type Passing } from "./circles";
import { createSimState } from "./simulate";
import type { BookCopy, EventType, HistoryEvent } from "./types";

/** What has to have passed between those whom an event is of, where that takes years. */
const TAKES: Partial<Record<EventType, Passing>> = {
  "war-declared": "war",
  "alliance-formed": "war",
  "vassal-sworn": "war",
  "treaty-signed": "war",
  "soldiers-hired": "war",
  raid: "war",
  "league-formed": "war",
  "league-joined": "war",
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
 * know each other, no craft is undersold from a land nobody knows, and none meet twice; wars, raids,
 * treaties and leagues, marriages, settlers, faiths, inventions, masters, books and sicknesses each
 * wait their time.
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
  const at = (settlement: number): number => settlements[settlement]?.province ?? -1;
  const seat = (realm: number): number => at(capital[realm] ?? -1);
  const circle = (province: number): number => state.circleOf[province]!;

  /** Where those are whom an event is of: the cities of a league, whoever was raided, else realms. */
  const between = (e: HistoryEvent): number[] => {
    if (e.type.startsWith("league-")) return [seat(e.realms[0]!), ...e.settlements.map(at)];
    if (e.type === "raid" && e.realms.length === 1) return [seat(e.realms[0]!), e.province];
    // Brothers who share a realm know each other, wherever its parts lie.
    const why = e.causes[0];
    const shared = why?.kind === "event" && h.events.type(why.event) === "realm-partitioned";
    return shared ? [] : e.realms.map(seat);
  };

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
      ...e.settlements.map(at),
      ...e.realms.map(seat),
    ].filter((p) => p >= 0);
    const strange = places.find((p) => !haveMet(ctx, places[0]!, p, "goods", e.year));
    if (strange !== undefined && !OF_ITSELF.has(e.type))
      bad(`is in provinces ${places[0]} and ${strange}`);
    const takes = TAKES[e.type];
    const [first, ...others] = takes === undefined ? [] : between(e);
    if (others.some((p) => !haveMet(ctx, first!, p, takes!, e.year)))
      bad(`is of realms ${e.realms.join(" and ")}, in lands that have not long known each other`);
    for (const c of e.causes) {
      if (c.kind !== "condition" || c.code !== "undersold") continue;
      if (!haveMet(ctx, e.province, at(h.crafts[c.value]!.settlement), "goods", e.year))
        bad(`has craft ${c.value} for a rival, in a land nobody there knows`);
    }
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
  for (const c of h.crafts) {
    if (c.from < 0) continue;
    if (!haveMet(ctx, at(h.crafts[c.from]!.settlement), at(c.settlement), "knowledge", c.since))
      add("not-met", `craft ${c.id} (year ${c.since}) has its masters from craft ${c.from}`);
  }
  for (const b of h.books) {
    if (
      b.about?.kind === "settlement" &&
      !haveMet(ctx, at(b.settlement), at(b.about.id), "knowledge", b.year)
    )
      add("not-met", `book ${b.id} (year ${b.year}) is about settlement ${b.about.id}`);
    b.copies.forEach(({ settlement, from }, k) => {
      const seen = (c: BookCopy): boolean =>
        haveMet(ctx, at(c.settlement), at(settlement), "knowledge", from);
      if (k > 0 && !b.copies.slice(0, k).some(seen))
        add("not-met", `book ${b.id} was copied in settlement ${settlement} in ${from}`);
    });
  }
  for (const e of h.epidemics) {
    const from = at(e.origin);
    const i = e.provinces.findIndex((p, k) => !haveMet(ctx, from, p, "sickness", e.infected[k]!));
    if (i >= 0)
      add("not-met", `epidemic ${e.id} reached province ${e.provinces[i]} in ${e.infected[i]}`);
  }
}
