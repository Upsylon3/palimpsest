import { coinName } from "../language/names";
import { haveMet } from "./circles";
import { GOOD, GOODS, type Good } from "./goods";
import { km } from "./religion";
import { habitsOf } from "./habits";
import type { HistorySystem } from "./simulate";
import { TRAITS } from "./traits";
import {
  GOVERNMENT,
  type Cause,
  type ConditionCode,
  type EventType,
  type HistoryEvent,
  type Subject,
  type Trait,
  type Treasure,
  type TreasureKind,
  type TreasureWay,
} from "./types";

/** Where treasures come from, how they change hands, and how they are lost and found. */
export const TREASURE_RULES = {
  /** The chance of a crown when a realm takes this form, of a sword for a ruler who won a war... */
  crown: { [GOVERNMENT.empire]: 0.5, [GOVERNMENT.kingdom]: 0.05 } as Partial<
    Record<number, number>
  >,
  sword: 0.012,
  /** ...and that the staff of a prophet is kept. */
  staff: 0.9,
  /** The chance of a great stone when a source is found, and each year after. */
  jewel: { found: 0.7, yearly: 0.0015 },
  /** The yearly chance that a town makes the finest thing of its craft for its ruler. */
  masterpiece: 0.0005,
  /** A sack: the victors take a treasure home, or it is buried in haste, or it breaks. */
  sack: { taken: 0.6, buried: 0.15, broken: 0.1 },
  /** Raiders who strike the place, and a new lord who has what he won brought to his seat. */
  raided: 0.3,
  spoils: 0.45,
  /** What destroys a place buries its treasures, or ruins them, with so many times its share. */
  ruin: { least: 0.3, factor: 0.4 },
  /** When a place is given up, its lord takes its treasures along, or nobody does. */
  carried: 0.6,
  /** A bride brings one along, though never a crown. */
  bride: 0.09,
  ransom: 0.3,
  /** Yearly, for a treasure at court: a pious ruler gives it to a house of worship, a greedy one sells it. */
  gift: 0.008,
  greed: 0.005,
  /** After a lost war the beaten sell one; the buyer pays this part of what he has. */
  beaten: 0.08,
  price: 0.1,
  /** Yearly, for any treasure: thieves. What they took turns up again somewhere, this likely a year. */
  theft: 0.0006,
  resurfaces: 0.02,
  /** A sword goes into the grave with the ruler it was made for. */
  grave: 0.15,
  /** Yearly, for what lies in the ground, from so many years on: somebody digs it up. */
  dugUp: { chance: 0.006, after: 20 },
  /** When the people of a holy place turn to another faith, the faithful save what was theirs. */
  rescued: 0.5,
} as const;

/** What each craft and each source gives a treasure of; other goods give none. */
export const MADE_OF: Partial<Record<Good, TreasureKind>> = {
  gems: "jewel",
  pearls: "jewel",
  amber: "jewel",
  arms: "sword",
  silk: "robe",
  cloth: "robe",
  porcelain: "vase",
  glass: "vase",
};

/** What breaks or burns is gone for good; the rest lies in the ground until somebody finds it. */
const FRAGILE: ReadonlySet<TreasureKind> = new Set(["robe", "vase"]);

const RUIN: ReadonlySet<EventType> = new Set(["fire", "flood", "earthquake", "eruption"]);

/** What the names of each kind of treasure are made of: what it is like, and a thing. */
const NAMED: Readonly<Record<TreasureKind, { things: string[]; looks: string[] }>> = {
  crown: { things: ["sun", "light", "star", "king", "law"], looks: ["golden", "high", "bright"] },
  sword: {
    things: ["thorn", "storm", "wolf", "hawk", "fire", "crow"],
    looks: ["iron", "swift", "bitter", "cold", "black", "wild"],
  },
  jewel: {
    things: ["star", "moon", "sun", "spring", "owl", "sea"],
    looks: ["red", "green", "blue", "white", "pale", "still"],
  },
  staff: {
    things: ["way", "light", "oak", "ash", "yew", "law"],
    looks: ["sacred", "old", "still"],
  },
  robe: {
    things: ["swan", "meadow", "sky", "salmon", "fern", "birch"],
    looks: ["red", "golden", "blue", "fair", "warm"],
  },
  vase: {
    things: ["moon", "reed", "heron", "pool", "willow", "bay"],
    looks: ["white", "blue", "still", "pale", "fair"],
  },
};

/**
 * The treasures system, last of all each year: it reads what happened and moves what lies where it
 * happened. A treasure is a crown (a realm became an empire or a kingdom), a sword (a ruler won a
 * war, or a town of smiths made it), a great stone (a source of gems, pearls or amber), the staff of
 * a prophet, or the finest robe or vase of a town. The record keeps where it lies; whose it is
 * follows from who holds the place (`ownersOf`), or from the faith whose house of worship keeps it.
 *
 * It changes hands by a sack, a raid, a conquest, a wedding, a ransom, a gift, a sale or a theft;
 * a sack, a fire, a flood or an earthquake buries it, and what lies in the ground is dug up with
 * 0.006 a year. Draws come from `ctx.rng("treasures")`. Build one per run.
 */
export function createTreasuresSystem(): HistorySystem {
  const R = TREASURE_RULES;
  let seen = 0;
  /** The seat of each realm as this system last saw it. */
  const seats = new Map<number, number>();
  /** Per province, the event that last changed its faith. */
  const converted = new Map<number, number>();
  /** The theft of each treasure that is out of sight. */
  const stolen = new Map<number, number>();
  /** The event that buried each treasure that lies in the ground. */
  const buried = new Map<number, number>();
  return {
    name: "treasures",
    every: 1,
    step(ctx, year) {
      const { state, society } = ctx;
      const h = society.history;
      const rng = ctx.rng("treasures");
      const { events } = ctx.log;
      const often = habitsOf(ctx);

      const provinceOf = (s: number): number => h.settlements[s]!.province;
      const ownerOf = (s: number): number => state.provinceOwner[provinceOf(s)]!;
      /** The seat of a realm that stands and holds it, else -1. */
      const seatOf = (realm: number): number => {
        if (realm < 0 || state.realmAlive[realm] !== 1) return -1;
        const s = state.realmCapital[realm]!;
        return s >= 0 && state.settlementAlive[s] === 1 && ownerOf(s) === realm ? s : -1;
      };
      const where = (t: Treasure): number => {
        const last = t.stays.at(-1)!;
        return last.until < 0 ? last.settlement : -1;
      };
      const faithOf = (t: Treasure): number => t.stays.at(-1)!.religion;
      /** What lies in a place: all of it, or only what its court has. */
      const lying = (s: number, court = false): Treasure[] =>
        s < 0 ? [] : h.treasures.filter((t) => where(t) === s && !(court && faithOf(t) >= 0));

      const tell = (
        type: EventType,
        t: Treasure,
        at: number,
        causes: Cause[],
        more: { realms?: number[]; settlements?: number[]; subjects?: Subject[]; actor?: number },
      ): number => {
        const { province, cell } = h.settlements[at]!;
        return ctx.log.add({
          year,
          type,
          province,
          cell,
          realms: [...new Set(more.realms ?? [])].filter((r) => r >= 0),
          peoples: [],
          settlements: more.settlements ?? [at],
          wars: [],
          provinces: [],
          causes,
          effects: [],
          notable: type !== "treasure-made" || t.kind === "crown",
          subjects: [{ kind: "treasure", id: t.id }, ...(more.subjects ?? [])],
          actor: more.actor ?? -1,
        });
      };
      const because = (event: number): Cause => ({ kind: "event", event });
      const condition = (code: ConditionCode, at: number, realm: number, value: number): Cause => ({
        kind: "condition",
        code,
        province: provinceOf(at),
        realm,
        people: -1,
        value,
      });
      /** The treasure lies in `settlement` from now on. */
      const lay = (
        t: Treasure,
        settlement: number,
        how: TreasureWay,
        event: number,
        religion = -1,
      ): void => {
        const last = t.stays.at(-1);
        if (last !== undefined && last.until < 0) last.until = year;
        t.stays.push({ settlement, how, event, from: year, until: -1, religion });
      };

      /** A new treasure, made at `at` for `subject`, out of `good`. */
      const make = (
        kind: TreasureKind,
        at: number,
        good: number,
        causes: Cause[],
        about: Subject | null,
        religion = -1,
      ): void => {
        const people = state.provincePeople[provinceOf(at)]!;
        if (people < 0) return;
        const language = society.languages[society.peoples[people]!.languageId]!;
        const { things, looks } = NAMED[kind];
        const words: string[][] = [];
        for (let i = 0; i < 4; i++) words.push([rng.pick(looks), rng.pick(things)]);
        const name = coinName(ctx.book, language, "treasure", words, year, people, rng);
        const t: Treasure = {
          id: h.treasures.length,
          kind,
          nameId: name.id,
          good,
          made: year,
          settlement: at,
          about,
          stays: [],
          ended: -1,
        };
        h.treasures.push(t);
        const realm = ownerOf(at);
        const to = religion >= 0 ? at : seatOf(realm);
        const event = tell("treasure-made", t, at, causes, {
          realms: [realm],
          settlements: to >= 0 && to !== at ? [at, to] : [at],
          subjects: about === null ? [] : [about],
        });
        lay(t, to >= 0 ? to : at, "made", event, religion);
      };

      /** Takes a treasure to the seat of `realm`. */
      const take = (t: Treasure, realm: number, how: TreasureWay, cause: number): boolean => {
        const from = where(t);
        const to = seatOf(realm);
        if (to < 0 || to === from) return false;
        const event = tell("treasure-taken", t, from, [because(cause)], {
          realms: [realm, ownerOf(from)],
          settlements: [from, to],
        });
        lay(t, to, how, event);
        return true;
      };
      /** Gives a treasure to the court of `realm`, or to a house of worship. */
      const give = (
        t: Treasure,
        to: number,
        how: TreasureWay,
        causes: Cause[],
        religion: number,
        subjects: Subject[],
        actor = -1,
      ): void => {
        const from = where(t);
        const event = tell("treasure-given", t, to, causes, {
          realms: [ownerOf(to), ownerOf(from)],
          settlements: to === from ? [to] : [to, from],
          subjects,
          actor,
        });
        lay(t, to, how, event, religion);
      };
      /** A treasure is buried, or gone for good when it breaks. */
      const lose = (
        t: Treasure,
        cause: number,
        forGood: boolean,
        subjects: Subject[] = [],
      ): void => {
        const at = where(t);
        const event = tell("treasure-lost", t, at, [because(cause)], {
          realms: [ownerOf(at)],
          subjects,
        });
        t.stays.at(-1)!.until = year;
        if (forGood) t.ended = event;
        else buried.set(t.id, event);
      };

      const from = seen;
      seen = events.length;
      for (let i = from; i < seen; i++) {
        const e = events.get(i)!;
        for (const f of e.effects)
          if (f.kind === "province-religion") converted.set(f.province, e.id);
        begin(e);
        if (h.treasures.length > 0) react(e);
      }
      yearly();
      for (const r of h.realms) {
        const s = seatOf(r.id);
        if (s >= 0) seats.set(r.id, s);
      }

      /** What an event of this year gives rise to. */
      function begin(e: HistoryEvent): void {
        if (e.type === "government-changed") {
          const realm = e.realms[0]!;
          const at = seatOf(realm);
          const chance = R.crown[state.realmGovernment[realm]!] ?? 0;
          if (at >= 0 && chance > 0 && rng.chance(chance))
            make("crown", at, -1, [because(e.id)], null);
        } else if (e.type === "peace") {
          const war = h.wars[e.wars[0]!]!;
          const winner =
            war.outcome === "attacker"
              ? war.attacker
              : war.outcome === "defender"
                ? war.defender
                : -1;
          const at = seatOf(winner);
          if (at < 0 || !rng.chance(R.sword)) return;
          const ruler = state.realmRuler[winner]!;
          if (ruler >= 0 && state.realmRegent[winner]! < 0)
            make("sword", at, -1, [because(e.id)], { kind: "character", id: ruler });
        } else if (e.type === "religion-founded") {
          const prophet = e.subjects.find((s) => s.kind === "character");
          const at = e.settlements[0]!;
          if (prophet === undefined || !rng.chance(R.staff)) return;
          make("staff", at, -1, [because(e.id)], prophet, e.subjects[0]!.id);
        } else if (e.type === "source-found") {
          const f = e.effects.find((x) => x.kind === "source");
          const source = f?.kind === "source" ? h.sources[f.source]! : undefined;
          if (source === undefined || MADE_OF[source.good] === undefined) return;
          const at = greatestIn(source.provinces);
          if (at >= 0 && rng.chance(R.jewel.found))
            make("jewel", at, GOOD[source.good], [because(e.id)], null);
        }
      }

      /** The greatest living settlement of some provinces, -1 for none. */
      function greatestIn(provinces: readonly number[]): number {
        let best = -1;
        for (const s of h.settlements) {
          if (state.settlementAlive[s.id] !== 1 || !provinces.includes(s.province)) continue;
          if (best < 0 || state.settlementPopulation[s.id]! > state.settlementPopulation[best]!)
            best = s.id;
        }
        return best;
      }

      /** What an event of this year does to the treasures that lie where it happened. */
      function react(e: HistoryEvent): void {
        switch (e.type) {
          case "settlement-sacked":
            for (const t of lying(e.settlements[0]!)) {
              const roll = rng.next();
              if (roll < R.sack.taken) take(t, e.realms[0]!, "plunder", e.id);
              else if (roll < R.sack.taken + R.sack.buried) lose(t, e.id, FRAGILE.has(t.kind));
              else if (roll < R.sack.taken + R.sack.buried + R.sack.broken && FRAGILE.has(t.kind))
                lose(t, e.id, true);
            }
            return;
          case "raid":
            for (const s of e.settlements)
              for (const t of lying(s))
                if (rng.chance(R.raided)) take(t, e.realms[0]!, "raid", e.id);
            return;
          case "province-conquered":
            for (const t of h.treasures) {
              const s = where(t);
              if (s < 0 || !e.provinces.includes(provinceOf(s)) || faithOf(t) >= 0) continue;
              if (rng.chance(R.spoils)) take(t, e.realms[0]!, "spoils", e.id);
            }
            return;
          case "settlement-abandoned":
            for (const t of lying(e.settlements[0]!)) {
              const seat = seatOf(ownerOf(e.settlements[0]!));
              if (seat >= 0 && rng.chance(R.carried)) lay(t, seat, "carried", e.id);
              else lose(t, e.id, FRAGILE.has(t.kind));
            }
            return;
          case "capital-moved": {
            const realm = e.realms[0]!;
            const old = seats.get(realm) ?? -1;
            const seat = seatOf(realm);
            if (old < 0 || seat < 0 || seat === old || ownerOf(old) !== realm) return;
            for (const t of lying(old, true)) lay(t, seat, "carried", e.id);
            return;
          }
          case "royal-marriage": {
            const [groom, bride] = e.realms as [number, number];
            const to = seatOf(groom);
            const t = lying(seatOf(bride), true).find((x) => x.kind !== "crown");
            if (to < 0 || t === undefined || !rng.chance(R.bride * often.brides)) return;
            give(t, to, "bride", [because(e.id)], -1, [e.subjects[1]!]);
            return;
          }
          case "ruler-freed": {
            const way = e.causes[0];
            if (way?.kind !== "condition" || way.code !== "ransom") return;
            const [own, captor] = e.realms as [number, number];
            const to = seatOf(captor);
            const t = lying(seatOf(own), true)[0];
            if (to < 0 || t === undefined || !rng.chance(R.ransom)) return;
            give(t, to, "ransom", [because(e.id)], -1, [e.subjects[0]!]);
            return;
          }
          case "peace": {
            const war = h.wars[e.wars[0]!]!;
            const loser =
              war.outcome === "attacker"
                ? war.defender
                : war.outcome === "defender"
                  ? war.attacker
                  : -1;
            const t = lying(seatOf(loser), true)[0];
            if (t !== undefined && rng.chance(R.beaten * often.sales))
              sell(t, loser, [because(e.id)]);
            return;
          }
          case "succession": {
            const late = e.subjects[1];
            for (const t of late === undefined ? [] : lying(seatOf(e.realms[0]!), true))
              if (t.kind === "sword" && t.about?.id === late!.id && rng.chance(R.grave))
                lose(t, e.id, false, [late!]);
            return;
          }
          default:
            if (!RUIN.has(e.type)) return;
            for (const f of e.effects) {
              if (f.kind !== "damage" || f.share < R.ruin.least) continue;
              for (const t of lying(f.settlement)) {
                if (!rng.chance(f.share * R.ruin.factor)) continue;
                lose(t, e.id, FRAGILE.has(t.kind));
              }
            }
        }
      }

      /** Sells a treasure to the richest court that trades with `seller`, if there is one. */
      function sell(t: Treasure, seller: number, causes: Cause[]): void {
        let buyer = -1;
        for (const r of h.routes) {
          if (state.routeActive[r.id] !== 1) continue;
          const [a, b] = [ownerOf(r.from), ownerOf(r.to)];
          const other = a === seller ? b : b === seller ? a : -1;
          if (other < 0 || other === seller || seatOf(other) < 0) continue;
          if (buyer < 0 || state.realmWealth[other]! > state.realmWealth[buyer]!) buyer = other;
        }
        const to = seatOf(buyer);
        const at = where(t);
        if (to < 0 || at < 0) return;
        const price = R.price * state.realmWealth[buyer]!;
        state.realmWealth[buyer]! -= price;
        state.realmWealth[seller]! += price;
        const event = tell("treasure-sold", t, to, causes, {
          realms: [buyer, seller],
          settlements: [to, at],
        });
        lay(t, to, "sale", event);
      }

      /** What needs no event to happen: gifts, sales, thieves, finds and new works. */
      function yearly(): void {
        for (const t of h.treasures) {
          if (t.ended >= 0 || t.made === year) continue;
          const last = t.stays.at(-1)!;
          const at = where(t);
          if (at < 0) {
            seek(t, last.settlement, last.until);
            continue;
          }
          if (last.from === year) continue;
          const realm = ownerOf(at);
          if (last.religion >= 0) {
            keepFaith(t, at, last.religion, realm);
            continue;
          }
          if (rng.chance(R.theft * often.thieves)) {
            const event = tell("treasure-stolen", t, at, [condition("thieves", at, realm, t.id)], {
              realms: [realm],
            });
            last.until = year;
            stolen.set(t.id, event);
            continue;
          }
          const ruler = realm < 0 || seatOf(realm) !== at ? -1 : state.realmRuler[realm]!;
          if (ruler < 0 || state.realmRegent[realm]! >= 0) continue;
          const { traits } = h.characters.get(ruler)!;
          const trait = (what: Trait): Cause[] => [
            condition("ruler-trait", at, realm, TRAITS.indexOf(what)),
          ];
          if (traits.includes("pious") && rng.chance(R.gift * often.gifts)) {
            const faith = state.realmReligion[realm]!;
            const holy = h.religions[faith]?.holySites.find(
              (s) => state.settlementAlive[s] === 1 && ownerOf(s) === realm,
            );
            const house = holy ?? at;
            if (faith < 0 || state.provinceReligion[provinceOf(house)] !== faith) continue;
            const giver: Subject = { kind: "character", id: ruler };
            const to: Subject = { kind: "religion", id: faith };
            give(t, house, "temple", trait("pious"), faith, [giver, to], ruler);
          } else if (traits.includes("greedy") && rng.chance(R.greed * often.sales))
            sell(t, realm, trait("greedy"));
        }
        for (const c of h.crafts) {
          const kind = MADE_OF[c.good];
          if (c.until >= 0 || kind === undefined) continue;
          if (!rng.chance(R.masterpiece * often.masters)) continue;
          const seat = seatOf(ownerOf(c.settlement));
          if (seat < 0) continue;
          make(
            kind,
            c.settlement,
            GOOD[c.good],
            [condition("masters", c.settlement, -1, c.id)],
            null,
          );
        }
        for (const s of h.sources) {
          if (s.found < 0 || s.found === year || s.spent >= 0) continue;
          if (MADE_OF[s.good] !== "jewel" || !rng.chance(R.jewel.yearly)) continue;
          const at = greatestIn(s.provinces);
          if (at < 0) continue;
          make("jewel", at, GOOD[s.good], [condition("rich-source", at, -1, s.id)], null);
        }
      }

      /** A treasure of a faith whose place turned to another: the faithful save it, or its lord has it. */
      function keepFaith(t: Treasure, at: number, faith: number, realm: number): void {
        const province = provinceOf(at);
        if (state.provinceReligion[province] === faith) return;
        const cause = converted.get(province);
        if (cause === undefined) return;
        const refuge = h.religions[faith]!.holySites.find(
          (s) =>
            s !== at &&
            state.settlementAlive[s] === 1 &&
            state.provinceReligion[provinceOf(s)] === faith,
        );
        if (refuge !== undefined && rng.chance(R.rescued)) {
          give(t, refuge, "rescued", [because(cause)], faith, [{ kind: "religion", id: faith }]);
          return;
        }
        const seat = seatOf(realm);
        const to = seat < 0 ? at : seat;
        const event = tell("treasure-taken", t, at, [because(cause)], {
          realms: [realm],
          settlements: to === at ? [at] : [at, to],
          subjects: [{ kind: "religion", id: faith }],
        });
        lay(t, to, "seized", event);
      }

      /** Somebody finds what was buried, or what thieves took comes to light in another town. */
      function seek(t: Treasure, lost: number, since: number): void {
        const theft = stolen.get(t.id);
        if (theft !== undefined) {
          if (!rng.chance(R.resurfaces)) return;
          const markets = h.settlements.filter(
            (s) =>
              s.id !== lost &&
              state.settlementAlive[s.id] === 1 &&
              state.settlementRole[s.id]! >= 1 &&
              ownerOf(s.id) >= 0 &&
              km(ctx, s.cell, h.settlements[lost]!.cell) < 1500 &&
              haveMet(ctx, s.province, h.settlements[lost]!.province, "goods", year),
          );
          if (markets.length === 0) return;
          find(t, rng.pick(markets).id, theft);
          stolen.delete(t.id);
          return;
        }
        if (year - since < R.dugUp.after || !rng.chance(R.dugUp.chance)) return;
        const at =
          state.settlementAlive[lost] === 1 ? lost : greatestIn([h.settlements[lost]!.province]);
        if (at < 0) return;
        find(t, at, buried.get(t.id)!);
      }

      function find(t: Treasure, at: number, loss: number): void {
        const realm = ownerOf(at);
        const seat = seatOf(realm);
        const to = seat < 0 ? at : seat;
        const event = tell("treasure-found", t, at, [because(loss)], {
          realms: [realm],
          settlements: to === at ? [at] : [at, to],
        });
        lay(t, to, "found", event);
      }
    },
  };
}

/** The good a treasure is made of, null for a crown, a staff or the sword of a ruler. */
export const madeOf = (t: Treasure): Good | null => GOODS[t.good] ?? null;
