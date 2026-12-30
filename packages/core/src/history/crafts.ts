import { kmApart } from "../geometry/place";
import { haveHeard, haveMet } from "./circles";
import { actorOf } from "./characters";
import { provinceLand } from "./economy";
import { GOOD, suitedLands, type Good } from "./goods";
import { INNOVATION, INNOVATIONS, eraYear, knows, learn, type InnovationId } from "./innovations";
import { latestEvent } from "./log";
import type { HistorySystem, SimContext } from "./simulate";
import type { Cause, Craft, EventType, Trait } from "./types";

/** What towns make for others to buy, and what it takes. */
export interface CraftDef {
  good: Good;
  /** The invention that its realm must know; people always made arms. */
  takes: InnovationId | null;
  /** No two towns nearer than this, km, live from it. */
  apart: number;
  /** Its furnaces need woods in the province, and burn them. */
  fuel?: true;
}

export const CRAFTS: readonly CraftDef[] = [
  { good: "arms", takes: null, apart: 500, fuel: true },
  { good: "cloth", takes: "treadle-loom", apart: 350 },
  { good: "glass", takes: "glassblowing", apart: 500, fuel: true },
  { good: "silk", takes: "silk-weaving", apart: 600 },
  { good: "sugar", takes: "sugar-refining", apart: 450 },
  { good: "paper", takes: "papermaking", apart: 450 },
  { good: "porcelain", takes: "porcelain", apart: 700, fuel: true },
];

/** How towns come to a craft, and how they lose it (docs/CALIBRATION.md). */
export const CRAFT_RULES = {
  /** Every so many years a town of so many people may take one up, with this chance... */
  every: 10,
  people: 4000,
  begins: 0.02,
  /** ...and so many times as often at the court of a ruler of such a kind, who calls masters in... */
  called: { times: 6, traits: ["ambitious", "generous", "worldly"] as readonly Trait[] },
  /** ...and keeps to it, until it has so many people. */
  second: 25_000,
  /** Where a sack ends a craft, the victors take its masters home with them this often... */
  taken: 0.4,
  /** ...and as often as this the masters flee instead, to the nearest town within so many km. */
  fled: { chance: 0.6, km: 1500 },
  /**
   * A town gives up, every ten years with this chance, where one within so many times the usual
   * distance makes the same and has so many times its people.
   */
  undersold: { apart: 2, times: 4, chance: 0.03 },
  /** Furnaces that have burned for so many years may have used up the woods, with this chance. */
  burned: { after: 100, chance: 0.02 },
  /** So many years pass before a town takes up again what it gave up. */
  rests: 120,
  /** A town of so many people has its craft in the chronicle. */
  great: 20_000,
} as const;

/** Whether the land of province `p` has what a craft takes. */
export function craftLand(world: SimContext["world"], craft: CraftDef, p: number): boolean {
  if ((suitedLands(world)[craft.good]?.[p] ?? 0) === 0) return false;
  return craft.fuel !== true || provinceLand(world).timber[p]! > 0;
}

/** The craft that an invention brings into the world, if any. */
export const craftOf = (id: InnovationId): CraftDef | undefined =>
  CRAFTS.find((c) => c.takes === id);

/** Whether a town of province `p` makes now what invention `i` brought. */
export function madeIn(ctx: Pick<SimContext, "society">, i: number, p: number): boolean {
  const craft = craftOf(INNOVATIONS[i]!.id);
  if (craft === undefined) return false;
  const { crafts, settlements } = ctx.society.history;
  return crafts.some(
    (c) => c.until < 0 && c.good === craft.good && settlements[c.settlement]!.province === p,
  );
}

/** The causes about a craft: of the one that the value names, or of land for the good it names. */
type CraftCause =
  | "craft-land"
  | "craftsmen-came"
  | "craftsmen-called"
  | "craftsmen-taken"
  | "craftsmen-fled"
  | "undersold"
  | "woods-burned";

/**
 * The crafts system, every year between the wars and trade. Every ten years a town of 4 000 whose
 * realm knows a craft (`CRAFTS`), on land that has what it takes, may take it up (2 %, six times as
 * often at the court of an ambitious, generous or worldly ruler), if none near has it: a
 * `craft-begun`, taught by masters of the nearest town that makes the same (`craftsmen-came`, or
 * `craftsmen-called` by the ruler), or else from the invention or its coming to the realm. An
 * invention is taken up at once where it was made. A town loses its craft (`craft-ended`) when it
 * shrinks to a village or is given up, when a greater one not far off undersells it, when its
 * furnaces have burned the woods, and when it is sacked, as likely as the sack was bad. Then the
 * victors take its masters home (`craftsmen-taken`), or they flee to a town near by
 * (`craftsmen-fled`), where they teach their craft, secret or not. What a town makes goes to market
 * (`provinceSupply`). Draws come from `ctx.rng("crafts")`.
 */
export function createCraftsSystem(): HistorySystem {
  const R = CRAFT_RULES;
  /** The events looked at so far. */
  let seen = 0;
  return {
    name: "crafts",
    every: 1,
    step(ctx, year) {
      const rng = ctx.rng("crafts");
      const { state } = ctx;
      const h = ctx.society.history;
      const { settlements, crafts } = h;
      const { mesh } = ctx.world.geography;
      const { events } = ctx.log;
      const km = (a: number, b: number): number =>
        kmApart(mesh, settlements[a]!.cell, settlements[b]!.cell);
      const people = (s: number): number => state.settlementPopulation[s]!;
      const isTown = (s: number): boolean =>
        state.settlementAlive[s] === 1 && state.settlementRole[s]! >= 1;
      const realmOf = (s: number): number => state.provinceOwner[settlements[s]!.province]!;
      const about = (code: CraftCause, s: number, value: number): Cause => ({
        kind: "condition",
        code,
        province: settlements[s]!.province,
        realm: realmOf(s),
        people: -1,
        value,
      });
      const tell = (
        type: "craft-begun" | "craft-ended",
        craft: Craft,
        causes: Cause[],
        notable: boolean,
        actor = -1,
      ): void => {
        const { province, cell } = settlements[craft.settlement]!;
        const owner = realmOf(craft.settlement);
        ctx.log.add({
          year,
          type,
          province,
          cell,
          realms: owner >= 0 ? [owner] : [],
          peoples: [],
          settlements: [craft.settlement],
          wars: [],
          provinces: [],
          causes,
          effects: [{ kind: "craft", craft: craft.id }],
          notable,
          ...(actor < 0 ? {} : { actor, subjects: [{ kind: "character", id: actor }] }),
        });
      };
      const begin = (
        good: Good,
        settlement: number,
        from: number,
        causes: Cause[],
        notable = false,
        actor = -1,
      ): void => {
        const first = !crafts.some((c) => c.good === good);
        const craft: Craft = { id: crafts.length, good, settlement, since: year, until: -1, from };
        crafts.push(craft);
        const known = notable || first || people(settlement) >= R.great;
        tell("craft-begun", craft, causes, known, actor);
      };
      const end = (craft: Craft, cause: Cause): void => {
        craft.until = year;
        tell("craft-ended", craft, [cause], people(craft.settlement) >= R.great);
      };
      /** What a town makes now. */
      const madeBy = (s: number): Craft[] =>
        crafts.filter((c) => c.until < 0 && c.settlement === s);
      /** Whether a town could take in masters of a craft. */
      const takesIn = (s: number, def: CraftDef): boolean =>
        isTown(s) &&
        craftLand(ctx.world, def, settlements[s]!.province) &&
        !madeBy(s).some((c) => c.good === def.good);

      /** After a sack: the victors take the masters of a craft with them, or these flee. */
      const scatter = (craft: Craft, victor: number, sack: Cause): void => {
        const def = CRAFTS.find((c) => c.good === craft.good)!;
        const town = craft.settlement;
        const homes = settlements.filter((s) => s.id !== town && takesIn(s.id, def));
        let code: CraftCause;
        let home: number;
        if (rng.chance(R.taken)) {
          const theirs = homes.filter((s) => realmOf(s.id) === victor);
          if (theirs.length === 0) return;
          code = "craftsmen-taken";
          home = theirs.reduce((a, b) => (people(b.id) > people(a.id) ? b : a)).id;
        } else {
          if (!rng.chance(R.fled.chance)) return;
          const near = homes.filter(
            (s) =>
              realmOf(s.id) >= 0 &&
              realmOf(s.id) !== victor &&
              km(s.id, town) <= R.fled.km &&
              haveMet(ctx, s.province, settlements[town]!.province, "knowledge", year),
          );
          if (near.length === 0) return;
          code = "craftsmen-fled";
          home = near.reduce((a, b) => (km(b.id, town) < km(a.id, town) ? b : a)).id;
        }
        const how = about(code, town, craft.id);
        if (def.takes !== null)
          learn(ctx, realmOf(home), INNOVATION[def.takes], home, [sack, how], year);
        begin(craft.good, home, craft.id, [sack, how], true);
      };

      // What befell the towns since last year.
      for (; seen < events.length; seen++) {
        const e = events.get(seen)!;
        const cause: Cause = { kind: "event", event: e.id };
        if (e.type === "innovation-appeared") {
          // It is taken up where it was made, in the largest town.
          const f = e.effects.find((v) => v.kind === "innovation")!;
          const craft = craftOf(INNOVATIONS[f.innovation]!.id);
          if (craft === undefined) continue;
          const towns = settlements.filter((s) => s.province === e.province && isTown(s.id));
          if (towns.length === 0) continue;
          const home = towns.reduce((a, b) => (people(b.id) > people(a.id) ? b : a));
          begin(craft.good, home.id, -1, [cause]);
        } else if (e.type === "settlement-sacked") {
          const share = e.effects.find((v) => v.kind === "damage")?.share ?? 0;
          for (const craft of madeBy(e.settlements[0]!)) {
            if (!rng.chance(share)) continue;
            end(craft, cause);
            scatter(craft, e.realms[0] ?? -1, cause);
          }
        } else if (e.type === "settlement-declined") {
          if (isTown(e.settlements[0]!)) continue;
          for (const craft of madeBy(e.settlements[0]!)) end(craft, cause);
        } else if (e.type === "settlement-abandoned") {
          // The place fell with all that was in it: that event says it.
          for (const craft of madeBy(e.settlements[0]!)) craft.until = e.year;
        }
      }
      if (year % R.every !== 0) return;

      for (const craft of crafts) {
        if (craft.until >= 0) continue;
        const s = craft.settlement;
        const here = settlements[s]!.province;
        const def = CRAFTS.find((c) => c.good === craft.good)!;
        const rival = crafts.find(
          (c) =>
            c.until < 0 &&
            c.good === craft.good &&
            people(c.settlement) >= R.undersold.times * people(s) &&
            km(c.settlement, s) <= R.undersold.apart * def.apart &&
            haveMet(ctx, settlements[c.settlement]!.province, here, "goods", year),
        );
        const age = year - craft.since;
        if (rival !== undefined && rng.chance(R.undersold.chance))
          end(craft, about("undersold", s, rival.id));
        else if (def.fuel === true && age >= R.burned.after && rng.chance(R.burned.chance))
          end(craft, about("woods-burned", s, age));
      }

      if (eraYear(year, ctx.world.settings.historyYears) < 50) return;
      for (const { id: s, province: p } of settlements) {
        if (!isTown(s) || people(s) < R.people) continue;
        const realm = realmOf(s);
        if (realm < 0) continue;
        const ruler = state.realmCapital[realm] === s ? actorOf(state, realm) : -1;
        const calls =
          ruler >= 0 && h.characters.get(ruler)!.traits.some((t) => R.called.traits.includes(t));
        for (const craft of CRAFTS) {
          if (craft.takes !== null && !knows(state, realm, craft.takes)) continue;
          if (!craftLand(ctx.world, craft, p)) continue;
          if (!rng.chance(R.begins * (calls ? R.called.times : 1))) continue;
          if (madeBy(s).length >= (people(s) >= R.second ? 2 : 1)) continue;
          const gaveUp = (c: Craft): boolean => c.settlement === s && c.good === craft.good;
          if (crafts.some((c) => gaveUp(c) && year - c.until < R.rests)) continue;
          const same = crafts.filter(
            (c) =>
              c.until < 0 &&
              c.good === craft.good &&
              haveHeard(ctx, p, settlements[c.settlement]!.province, "knowledge", year),
          );
          if (same.some((c) => km(c.settlement, s) < craft.apart)) continue;
          if (same.length > 0) {
            const from = same.reduce((a, b) => (km(b.settlement, s) < km(a.settlement, s) ? b : a));
            const code = calls ? "craftsmen-called" : "craftsmen-came";
            const why = about(code, from.settlement, from.id);
            begin(craft.good, s, from.id, [why], false, calls ? ruler : -1);
          } else {
            // Nobody made it any more, or nobody yet: people had the land, and had learned how.
            const learned =
              craft.takes === null ? undefined : lastLearned(ctx, realm, INNOVATION[craft.takes]);
            const why: Cause =
              learned === undefined
                ? about("craft-land", s, GOOD[craft.good])
                : { kind: "event", event: learned };
            begin(craft.good, s, -1, [why]);
          }
        }
      }
    },
  };
}

const LEARNED: ReadonlySet<EventType> = new Set(["innovation-adopted", "innovation-appeared"]);

/** The event in which `realm` learned innovation `i`, if it did so itself. */
function lastLearned(ctx: SimContext, realm: number, i: number): number | undefined {
  return latestEvent(ctx.log, LEARNED, (e) =>
    e.effects.some((f) => f.kind === "innovation" && f.realm === realm && f.innovation === i),
  )?.id;
}
