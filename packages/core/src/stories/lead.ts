import { treasureGloss } from "../text/treasures";
import { captivities, heldFrom } from "../history/held";
import { cargoAt, GOODS } from "../history/goods";
import { roadCourse } from "../history/roads";
import type { YearState } from "../history/state";
import { LANDMARK_STATE, type Character, type Reign, type War } from "../history/types";
import { BOOK_WORDS } from "../text/books";
import { describeEvent } from "../text/describe";
import { GOOD_LINES, PLURAL_GOODS } from "../text/goods";
import {
  isYearPart,
  reignsOf,
  throneTitle,
  type EntityKind,
  type EntityRef,
  type SentencePart,
} from "../text/entity";
import { group, nth, type Piece } from "../text/parts";
import { LIVES_AS } from "../text/ways";
import type { World } from "../world/types";
import { chronicleOf, countAt, idAt, peakOf } from "./chronicle";
import { townIn } from "./closing";
import { detectorOf } from "./find";
import { tellFinding } from "./tell";
import { Teller, counted, inWords, provinces, sentence, years } from "./teller";
import type { Finding } from "./types";

/** What a page says of its subject above the facts. */
export interface Lead {
  /** What it is, in one sentence, or in those of a finding that says it; null when nothing is known. */
  what: SentencePart[] | null;
  /** Up to three unusual things about it, the most surprising first. */
  unusual: SentencePart[][];
}

/** The most unusual things a page tells. */
const MOST = 3;

/** Findings that say what their subject is: one of them opens the page, in place of a sentence. */
const SAYS_WHAT: readonly string[] = ["war.realms", "plague.toll", "house.thrones"];

/** Findings that say how large a realm was at its height. */
const SAYS_HEIGHT: readonly string[] = ["realm.share", "realm.small", "realm.brief-empire"];

/** What the sentences after the first will tell, which it need not. */
interface Next {
  names(kind: EntityKind, id: number): boolean;
  rules: ReadonlySet<string>;
}

/**
 * What a page says first of `ref`, as the world stood in the year of `state`: what it is, then what
 * is unusual about it among `findings` (`Stories.findings`). It tells only what has happened by
 * then. `ref` is something that exists by that year, or did.
 */
export function leadOf(
  world: World,
  findings: readonly Finding[],
  ref: EntityRef,
  state: YearState,
): Lead {
  const told: Finding[] = [];
  const known = findings
    .filter((f) => f.subject.id === ref.id && f.subject.kind === ref.kind && f.known <= state.year)
    .filter((f) => detectorOf(f).plain?.(f) !== true)
    .sort((a, b) => a.subjects - b.subjects || a.worlds - b.worlds);
  for (const f of known) {
    const { topic } = detectorOf(f);
    const same = (x: Finding): boolean =>
      x.family === f.family || (topic !== undefined && detectorOf(x).topic === topic);
    if (told.length < MOST && !told.some(same)) told.push(f);
  }
  const opens = told.find((f) => SAYS_WHAT.includes(f.detector));
  const now = state.year;
  const unusual = told
    .filter((f) => f !== opens)
    .map((f, i, all) => tellFinding(world, f, { as: "it", last: all[i - 1], now }));
  const named = new Set(
    unusual.flat().map((p) => {
      return typeof p === "string" || isYearPart(p) ? "" : `${p.ref.kind}:${p.ref.id}`;
    }),
  );
  const next: Next = {
    names: (kind, id) => named.has(`${kind}:${id}`),
    rules: new Set(told.map((f) => f.detector)),
  };
  const what =
    opens === undefined ? whatItIs(world, ref, state, next) : tellFinding(world, opens, { now });
  /** The subject's own name leads nowhere: its page is the one being read. */
  const here = (parts: readonly SentencePart[]): SentencePart[] =>
    parts.map((p) => {
      const own = typeof p !== "string" && !isYearPart(p) && p.ref.kind === ref.kind;
      return own && p.ref.id === ref.id ? p.text : p;
    });
  return { what: what === null ? null : here(what), unusual: unusual.map(here) };
}

/** What `ref` is in the year of `state`, or was; null for something the world has no record of. */
function whatItIs(
  world: World,
  ref: EntityRef,
  state: YearState,
  next: Next,
): SentencePart[] | null {
  if (ref.kind === "event") {
    const e = world.society.history.events[ref.id];
    return e === undefined ? null : describeEvent(world, e);
  }
  const said = WHAT[ref.kind](new Teller(chronicleOf(world), state.year), ref.id, state, next);
  return said === null ? null : sentence(said);
}

type Say = (t: Teller, id: number, s: YearState, next: Next) => Piece | null;

/** Whether something that ended in `ended` (-1 while it lasts) is over by the reader's year. */
const over = (t: Teller, ended: number): boolean => ended >= 0 && ended <= t.now;

/** The ids below `n` that pass `test`. */
const idsWhere = (n: number, test: (id: number) => boolean): number[] =>
  Array.from({ length: n }, (_, id) => id).filter(test);

/**
 * A land or a water among those of its kind: "X is the third largest sea of the world". One that is
 * not among the first ten by `size` is told by what `plain` says of it, and one that nobody has named
 * yet is "this sea".
 */
function feature(
  t: Teller,
  [kind, id, nameId]: readonly [EntityKind, number, number | undefined],
  noun: string,
  size: number,
  sizes: readonly number[],
  plain: (it: Piece, named: boolean) => Piece,
): Piece {
  const name = t.c.world.society.names[nameId ?? -1];
  const named = name !== undefined && name.coinedYear <= t.now;
  const it = named ? t.name(kind, id) : "this";
  const place = sizes.filter((x) => x > size).length;
  if (sizes.length === 1) return [it, ` is the only ${noun} of the world`];
  if (place < 10 && noun !== "islet")
    return [it, ` is the ${place === 0 ? "" : `${nth(place + 1)} `}largest ${noun} of the world`];
  return plain(named ? it : `this ${noun}`, named);
}

/** A land or a sea too small to be one of the largest, by its area. */
const covering =
  (noun: string, km2: number) =>
  (it: Piece, named: boolean): Piece => [
    it,
    named ? ` is ${withArticle(noun)} of ` : " covers ",
    `${group(km2)} km²`,
  ];

/** "a sea", "an island". */
const withArticle = (noun: string): string => `${/^[aeiou]/.test(noun) ? "an" : "a"} ${noun}`;

const GOALS: Record<War["goalKind"], (t: Teller, w: War, lands: Piece) => Piece> = {
  claim: (_t, _w, lands) => [" over ", lands, ", which it claimed"],
  conquest: (_t, _w, lands) => [" to take ", lands],
  succession: (t, w) =>
    w.claimant >= 0 ? [" to put ", t.person(w.claimant), " on its throne"] : " over its throne",
  "holy-war": (_t, _w, lands) => [" in a holy war over ", lands],
  independence: () => " to be free of its rule",
  revolt: (_t, _w, lands) => [" over ", lands, ", which had risen in revolt"],
  goods: (_t, w, lands) => [` for the ${GOODS[w.good]!} of `, lands],
};

/** "King of Ashford": a throne with the realm by its bare name, as it stood by the reign's end. */
function throne(t: Teller, r: Reign): Piece {
  const h = t.c.history;
  const text = t.c.world.society.names[h.realms[r.realm]!.nameId]!.text;
  return [
    `${throneTitle(h, r, over(t, r.end) ? r.end : t.now)} of `,
    { ref: { kind: "realm", id: r.realm }, text },
  ];
}

/** Who someone who never ruled was, by those they were closest to; null when nobody knows. */
function kin(t: Teller, who: Character): Piece | null {
  const h = t.c.history;
  const word = (man: string, woman: string): string => (who.sex === "female" ? woman : man);
  const parentsOf = (id: number): number[] =>
    [h.characters[id]!.father, h.characters[id]!.mother].filter((x) => x >= 0);
  const reigned = (id: number): boolean => reignsOf(h, id).some((r) => r.start <= t.now);
  const parents = parentsOf(who.id);
  const spouses = h.marriages
    .filter((m) => m.year <= t.now && (m.husband === who.id || m.wife === who.id))
    .map((m) => (m.husband === who.id ? m.wife : m.husband));
  const ties: [string, number[]][] = [
    [word("a son", "a daughter"), parents],
    [word("the husband", "the wife"), spouses],
    [word("a grandson", "a granddaughter"), parents.flatMap(parentsOf)],
  ];
  for (const [tie, all] of ties) {
    const ruler = all.find(reigned);
    if (ruler !== undefined) return [`${tie} of `, t.person(ruler)];
  }
  const known = ties.find(([, all]) => all.length > 0);
  return known === undefined ? null : [`${known[0]} of `, t.person(known[1][0]!)];
}

/** The realm whose armies someone led first, -1 for none by the reader's year. */
function ledFor(t: Teller, id: number): number {
  for (const e of t.c.history.events) {
    if (e.year > t.now) break;
    const side = e.type === "battle" ? e.subjects.findIndex((x) => x.id === id) : -1;
    if (side >= 0) return e.realms[side]!;
  }
  return -1;
}

const WHAT: Record<Exclude<EntityKind, "event">, Say> = {
  world: (t, _, s) => {
    const alive = (of: Uint8Array): number => of.reduce((n, x) => n + x, 0);
    const faiths = t.c.faithSizes.filter((list) => countAt(list, t.now) > 0).length;
    const all = [
      counted(alive(s.realmAlive), "realm", "realms"),
      counted(alive(s.peopleAlive), "people", "peoples"),
      counted(faiths, "faith", "faiths"),
    ];
    return ["in ", t.year(t.now), ", the known world has ", t.list(all, "", "")];
  },
  realm: (t, id, s, next) => {
    const { ended, people } = t.c.history.realms[id]!;
    const sizes = t.c.sizes[id]!;
    if (over(t, ended)) {
      const height = `, and ruled ${provinces(peakOf(sizes).count)} at its height`;
      const told = SAYS_HEIGHT.some((rule) => next.rules.has(rule));
      return [t.realm(id), " was a realm of ", t.people(people), told ? "" : height];
    }
    const [lord, seat, ruler] = [s.realmOverlord[id]!, s.realmCapital[id]!, s.realmRuler[id]!];
    return [
      t.realm(id),
      lord < 0 ? "" : [", a vassal of ", t.realm(lord), ","],
      ` rules ${provinces(countAt(sizes, t.now))}`,
      seat < 0 ? "" : [" from ", t.place(seat)],
      ruler < 0 ? "" : [", under ", t.person(ruler)],
    ];
  },
  province: (t, id, s) => {
    const people = s.provincePeople[id]!;
    const owner = s.provinceOwner[id]!;
    const { features, names } = t.c.world.society;
    const named = names[features.province[id] ?? -1];
    const it =
      named !== undefined && named.coinedYear <= t.now ? t.name("province", id) : "this land";
    if (people < 0) return ["nobody lives in ", it];
    return owner < 0
      ? [it, " is a land of ", t.people(people), " that no realm rules"]
      : [it, " is a province of ", t.realm(owner), " where ", t.people(people), " live"];
  },
  settlement: (t, id, s) => {
    const x = t.c.history.settlements[id]!;
    if (!over(t, x.abandoned)) return [t.place(id), " is ", townIn(t, id, s)];
    const last = x.abandoned - 1;
    const owner = idAt(t.c.owners[x.province]!, last);
    return [
      t.place(id),
      ` was a ${t.townWord(id)}`,
      owner < 0 ? "" : [" of ", t.realm(owner, last)],
      ` that stood for ${years(x.abandoned - x.founded)}`,
    ];
  },
  people: (t, id) => {
    const p = t.c.world.society.peoples[id]!;
    const sizes = t.c.peopleSizes[id]!;
    return [
      t.people(id),
      `, ${LIVES_AS[p.culture.subsistence]}`,
      p.parent < 0
        ? " and one of the first peoples of the world,"
        : [" who split from ", t.people(p.parent), " in ", t.year(p.founded), ","],
      over(t, p.ended)
        ? ` lived in ${provinces(peakOf(sizes).count)} at their height`
        : ` live in ${provinces(countAt(sizes, t.now))}`,
    ];
  },
  language: (t, id) => {
    const { languages, peoples } = t.c.world.society;
    const { parent } = languages[id]!;
    const speakers = peoples.filter(
      (p) => p.languageId === id && p.founded <= t.now && !over(t, p.ended),
    );
    return [
      t.name("language", id),
      " is ",
      parent < 0
        ? "one of the first languages of the world"
        : ["a daughter language of ", t.name("language", parent)],
      speakers.length === 0
        ? ", and nobody speaks it any more"
        : [
            ", spoken by ",
            t.list(
              speakers.map((p) => t.people(p.id)),
              "people",
              "peoples",
            ),
          ],
    ];
  },
  war: (t, id) => {
    const w = t.c.history.wars[id]!;
    const lands = w.goal.map((p) => t.name("province", p, w.started));
    const ends = { attacker: ", and won", defender: ", and lost", "white-peace": "", ongoing: "" };
    return [
      t.realm(w.attacker, w.started),
      " attacked ",
      t.realm(w.defender, w.started),
      GOALS[w.goalKind](t, w, t.list(lands, "province", "provinces", 3)),
      !over(t, w.ended)
        ? ". The war is not over"
        : w.outcome === "white-peace"
          ? ". Neither side won"
          : ends[w.outcome],
    ];
  },
  character: (t, id, s) => {
    const h = t.c.history;
    const who = h.characters[id]!;
    const dead = over(t, who.died);
    const is = dead ? " was " : " is ";
    const it = t.person(id);
    const reigns = reignsOf(h, id).filter((r) => r.start <= t.now);
    if (reigns.length > 0) {
      const now = dead ? [] : reigns.filter((r) => !over(t, r.end));
      const last = new Map((now.length > 0 ? now : reigns).map((r) => [r.realm, r]));
      const thrones = [...last.values()].map((r) => throne(t, r));
      const regent = now.length > 0 ? s.realmRegent[now[0]!.realm]! : -1;
      const held = regent < 0 ? undefined : heldFrom(h, now[0]!.realm, t.now);
      return [
        it,
        dead || now.length > 0 ? is : " was once ",
        t.list(thrones, "realm", "realms"),
        regent < 0
          ? ""
          : [
              held === undefined
                ? ", but "
                : [", but sits in the prison of ", t.realm(held.captor), ", and "],
              t.person(regent),
              ` governs in ${who.sex === "female" ? "her" : "his"} name`,
            ],
      ];
    }
    const faith = h.religions.find((r) => r.founder === id && r.founded <= t.now);
    if (faith !== undefined) return [it, is, "the prophet of ", t.faith(faith.id)];
    const served = h.reigns.find((r) => r.regent === id && r.start <= t.now);
    if (served !== undefined) {
      const done = dead || over(t, served.regencyEnd);
      return [
        it,
        done ? " governed " : " governs ",
        t.realm(served.realm, done ? served.start : t.now),
        " in the name of ",
        t.person(served.ruler),
      ];
    }
    for (const held of captivities(h)) {
      const time = held.regents.find((r) => r.id === id && r.from <= t.now);
      if (time === undefined) continue;
      const done = dead || over(t, time.to);
      return [
        it,
        done ? " governed " : " governs ",
        t.realm(held.realm, done ? time.from : t.now),
        " while ",
        t.person(held.ruler),
        ` ${done ? "was" : "is"} a prisoner of `,
        t.realm(held.captor, time.from),
      ];
    }
    const wrote = h.books.filter((b) => b.author === id && b.year <= t.now);
    if (wrote.length > 0)
      return [
        it,
        dead ? " was a scholar of " : " is a scholar of ",
        t.place(wrote[0]!.settlement, wrote[0]!.year),
        ` who ${dead ? "wrote" : "has written"} `,
        wrote.length === 1 ? t.name("book", wrote[0]!.id) : `${inWords(wrote.length)} books`,
      ];
    const tie = kin(t, who);
    if (tie !== null) return [it, is, tie];
    const realm = ledFor(t, id);
    if (realm >= 0) return [it, dead ? " led" : " leads", " the armies of ", t.realm(realm)];
    return who.people < 0 ? null : [it, is, "one of ", t.people(who.people)];
  },
  dynasty: (t, id, s) => {
    const h = t.c.history;
    const d = h.dynasties[id]!;
    const gone = over(t, d.extinct);
    const it = t.house(id);
    const list = (realms: number[], year?: number): Piece =>
      t.list(
        realms.map((r) => t.realm(r, year)),
        "realm",
        "realms",
      );
    const holds = idsWhere(h.realms.length, (r) => {
      return s.realmAlive[r] === 1 && h.characters[s.realmRuler[r]!]?.dynasty === id;
    });
    if (!gone && holds.length > 0) return [it, " rules ", list(holds)];
    const held = h.reigns.filter((r) => r.dynasty === id && r.start <= t.now).map((r) => r.realm);
    if (held.length > 0) return [it, gone ? " ruled " : " once ruled ", list([...new Set(held)])];
    return [
      it,
      gone ? " was " : " is ",
      d.parent < 0 ? "a family" : ["a branch of ", t.house(d.parent)],
      gone ? " that never had a throne" : " that has never had a throne",
    ];
  },
  religion: (t, id, s, next) => {
    const r = t.c.history.religions[id]!;
    const sizes = t.c.faithSizes[id]!;
    const origin =
      r.founder >= 0
        ? next.names("character", r.founder)
          ? ""
          : [", first preached by ", t.person(r.founder), ","]
        : r.parent >= 0 && !next.names("religion", r.parent)
          ? [", which broke away from ", t.faith(r.parent), ","]
          : "";
    const it = [t.faith(id), origin];
    if (over(t, r.ended)) return [it, ` had ${provinces(peakOf(sizes).count)} at its height`];
    const n = countAt(sizes, t.now);
    if (n > 0) return [it, ` is followed in ${provinces(n)}`];
    const courts = idsWhere(s.realmAlive.length, (x) => {
      return s.realmAlive[x] === 1 && s.realmReligion[x] === id;
    }).map((x) => t.realm(x));
    return courts.length === 0
      ? [it, " has no province left"]
      : [it, " is followed only at the court of ", t.list(courts, "realm", "realms")];
  },
  landmark: (t, id, s) => {
    const l = t.c.history.landmarks[id]!;
    const it = t.name("landmark", id);
    const where = l.settlement >= 0 ? t.place(l.settlement) : t.name("province", l.province);
    const by = t.realm(l.builder, l.begun);
    const state = s.landmarkState[id];
    if (state === LANDMARK_STATE.building) return [by, " is building ", it, " in ", where];
    const many = t.isPlural({ kind: "landmark", id });
    const now = over(t, l.ruined)
      ? "in ruins"
      : state === LANDMARK_STATE.damaged
        ? "damaged"
        : null;
    return [
      it,
      " in ",
      where,
      many ? " were built by " : " was built by ",
      by,
      now === null ? "" : `, and ${many ? "are" : "is"} ${now}`,
    ];
  },
  route: (t, id) => {
    const r = t.c.history.routes[id]!;
    const goods = cargoAt(r, t.now);
    return [
      t.name("route", id),
      over(t, r.closed) ? " carried " : " carries ",
      goods.length === 0 ? "a little of everything" : t.list(goods, "good", "goods", 8),
    ];
  },
  epidemic: (t, id) => {
    const e = t.c.history.epidemics[id]!;
    const it = t.name("epidemic", id);
    if (e.kind !== "great") return [it, " broke out in ", t.place(e.origin, e.began)];
    const before = t.c.history.epidemics.filter((x) => x.kind === "great" && x.began < e.began);
    const rank = nth(before.length + 1);
    return over(t, e.ended)
      ? [it, ` was the ${rank} great plague the world had known`]
      : [it, ` is the ${rank} great plague the world has known`];
  },
  innovation: (t, id, s, next) => {
    const first = t.c.history.innovations[id]!;
    const alive = idsWhere(s.realmAlive.length, (r) => s.realmAlive[r] === 1);
    const knows = alive.filter((r) => ((s.realmInnovations[r]! >>> id) & 1) === 1).length;
    return [
      t.name("innovation", id),
      next.names("realm", first.realm)
        ? ""
        : [", first known to ", t.realm(first.realm, first.year), ","],
      knows === alive.length
        ? " is known to every realm"
        : ` is known to ${inWords(knows)} of the world's ${counted(alive.length, "realm", "realms")}`,
    ];
  },
  landmass: (t, id) => {
    const { landmasses } = t.c.world.geography;
    const m = landmasses[id];
    if (m === undefined) return null;
    const alike = landmasses.filter((x) => x.kind === m.kind).map((x) => x.areaKm2);
    const about = ["landmass", id, t.c.world.society.features.landmass[id]] as const;
    return feature(t, about, m.kind, m.areaKm2, alike, covering(m.kind, m.areaKm2));
  },
  water: (t, id) => {
    const { waterBodies } = t.c.world.geography;
    const b = waterBodies[id];
    if (b === undefined) return null;
    const alike = waterBodies.filter((x) => x.kind === b.kind).map((x) => x.areaKm2);
    const about = ["water", id, t.c.world.society.features.waterBody[id]] as const;
    return feature(t, about, b.kind, b.areaKm2, alike, covering(b.kind, b.areaKm2));
  },
  lake: (t, id) => {
    const { lakes } = t.c.world.geography.hydrology;
    const l = lakes.find((x) => x.id === id);
    if (l === undefined) return null;
    const about = ["lake", id, t.c.world.society.features.lake[id]] as const;
    const sizes = lakes.map((x) => x.cells.length);
    return feature(t, about, "lake", l.cells.length, sizes, (it, named) =>
      l.endorheic ? [it, " has no outlet"] : [it, named ? " is a lake" : " drains into a river"],
    );
  },
  river: (t, id) => {
    const { rivers } = t.c.world.geography.hydrology;
    const r = rivers.find((x) => x.id === id);
    if (r === undefined) return null;
    const about = ["river", id, t.c.world.society.features.river[id]] as const;
    const mouth = { sea: "the sea", lake: "a lake", river: "another river", basin: "a dry basin" };
    const sizes = rivers.map((x) => x.dischargeAtEnd);
    return feature(t, about, "river", r.dischargeAtEnd, sizes, (it) => [
      it,
      ` flows into ${mouth[r.endsIn]}`,
    ]);
  },
  range: (t, id) => {
    const name = t.c.world.society.names[t.c.world.society.features.range[id] ?? -1];
    const named = name !== undefined && name.coinedYear <= t.now;
    return [named ? t.name("range", id) : "this", " is a mountain range"];
  },
  volcano: (t, id) => {
    const { features, names, history } = t.c.world.society;
    const name = names[features.volcano[id] ?? -1];
    const it = name !== undefined && name.coinedYear <= t.now ? t.name("volcano", id) : "this";
    const seen = history.events.filter(
      (e) => e.type === "eruption" && e.subjects[0]!.id === id && e.year <= t.now,
    );
    const last = seen.at(-1);
    if (last === undefined) return [it, " is a volcano that nobody has seen erupt"];
    return [
      it,
      ` is a volcano that has erupted ${seen.length === 1 ? "once" : `${inWords(seen.length)} times`}, `,
      seen.length === 1 ? "in " : "last in ",
      t.year(last.year),
    ];
  },
  good: (t, id) => {
    const good = GOODS[id]!;
    return [t.name("good", id), PLURAL_GOODS.has(good) ? " are " : " is ", GOOD_LINES[good]];
  },
  road: (t, id) => {
    const r = t.c.history.roads[id]!;
    const { stops } = roadCourse(r, t.now);
    const gone = over(t, r.ended);
    return [
      t.name("road", id),
      gone ? " was" : " is",
      ` the way of ${r.good} from `,
      t.name("settlement", stops[0]!),
      " to ",
      t.name("settlement", stops.at(-1)!),
      `, over ${inWords(stops.length)} markets`,
      ...(gone ? ["; nobody has travelled it since ", t.year(r.ended)] : []),
    ];
  },
  treasure: (t, id) => {
    const h = t.c.history;
    const treasure = h.treasures[id]!;
    const gone = over(t, h.events[treasure.ended]?.year ?? -1);
    const stay = treasure.stays.filter((s) => s.from <= t.now).at(-1)!;
    const place = t.place(stay.settlement, over(t, stay.until) ? stay.until : t.now);
    const made = treasure.stays[0]!;
    return [
      t.name("treasure", id),
      gone ? " was " : " is ",
      ...treasureGloss(t.c.world, treasure),
      treasure.kind === "jewel" ? ", found in " : ", made in ",
      t.year(treasure.made),
      gone
        ? ["; it was destroyed at ", place]
        : over(t, stay.until)
          ? ["; it was last seen at ", place, " in ", t.year(stay.until)]
          : stay === made
            ? ["; it still lies at ", place]
            : [
                "; it lies at ",
                place,
                stay.religion >= 0 ? [", in the house of worship of ", t.faith(stay.religion)] : "",
              ],
    ];
  },
  book: (t, id) => {
    const b = t.c.history.books[id]!;
    const have = b.copies.filter((c) => c.from <= t.now && !over(t, c.until)).length;
    return [
      t.name("book", id),
      over(t, b.lost < 0 ? -1 : t.c.history.events[b.lost]!.year) ? " was " : " is ",
      `${BOOK_WORDS[b.kind]}, written by `,
      t.person(b.author),
      " in ",
      t.place(b.settlement, b.year),
      have === 0
        ? "; nobody has a copy any more"
        : have === 1
          ? "; one place has a copy"
          : `; ${inWords(have)} places have a copy`,
    ];
  },
};
