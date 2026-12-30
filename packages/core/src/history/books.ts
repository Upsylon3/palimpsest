import { asksAt } from "./asks";
import { conceptsOf } from "../language/concepts";
import type { Prng } from "../rng/prng";
import { makeScholar } from "./characters";
import { haveHeard, haveMet } from "./circles";
import { familyOf, isHeld } from "./family";
import { INNOVATIONS, canLearn, knows, latestLearning, learn, secretsNow } from "./innovations";
import { latestEvent } from "./log";
import type { HistorySystem, SimContext } from "./simulate";
import { km } from "./religion";
import {
  LANDMARK_STATE,
  GOVERNMENT,
  type Book,
  type BookKind,
  type BookTopic,
  type Cause,
  type Effect,
  type EventType,
  type HistoryEvent,
  type Subject,
  type Trait,
} from "./types";

/** Who writes books, what they are about, how they travel and how they burn. */
export const BOOK_RULES = {
  /** The yearly chance that a book is written at a school that stands. */
  writes: 0.02,
  /** Where the faith asks everybody to read, so many times as often, and as often about it. */
  readers: 1.5,
  /** The chance that the ruler wrote it, one of these. */
  ruler: 0.1,
  learned: ["diligent", "pious", "just"] as readonly Trait[],
  grown: 25,
  /** ...else that a living scholar of the place wrote it, who wrote fewer than so many. */
  again: 0.6,
  most: 5,
  /** The chance that an invention is written down at once, where its realm has a school. */
  invention: 0.7,
  /** A secret is so many times as likely to be written about as what anybody may know. */
  secret: 0.1,
  /** Where people print, so many times as many books are written, and copied. */
  printed: { writes: 1.5, copied: 4 },
  /** How likely each kind of book is, where there is something for it to be about. */
  weights: { chronicle: 3, life: 2, teaching: 1.5, craft: 2, travels: 1.5, songs: 1.5 },
  /** What a chronicle tells of, at most so many years later: each war, each great plague... */
  war: { share: 1, years: 30 },
  plague: { share: 1, years: 30 },
  /** ...and the realm itself, once it is so old. */
  annals: { share: 0.5, years: 100 },
  /** The ruler of a life reigned so long, and died at most so many years ago. */
  life: { years: 40, reign: 15 },
  /** Priests who rule have so many times more books of faith written. */
  priests: 3,
  /**
   * Travels go so far, km, at least and at most: over so many markets, to the holy city of the
   * faith or to the greatest city that is not its own, if so many people live there.
   */
  travels: { km: 300, most: 2500, markets: 6, great: 20_000 },
  /** The yearly chance per living copy (so many count) that one more is made elsewhere. */
  copied: 0.015,
  counted: 3,
  /** The yearly chance that a book on a craft comes to a market whose realm does not know it. */
  wanted: 0.1,
  /** Whatever destroys this share of a place burns each copy there, with the chance of its share. */
  burns: { least: 0.25, chance: 0.9 },
  /** The loss of so many copies at once is notable, as is that of a last copy. */
  notable: 5,
} as const;

/** How much more people write in a province whose faith asks everybody to read. */
function reading(ctx: SimContext, province: number, year: number): number {
  const faith = ctx.society.history.religions[ctx.state.provinceReligion[province]!];
  return faith !== undefined && asksAt(faith, year).includes("reading") ? BOOK_RULES.readers : 1;
}

/** How many patterns the titles of each kind of book have (`bookTitle` in `text/books.ts`). */
export const TITLE_FORMS: Readonly<Record<BookKind, number>> = {
  chronicle: 2,
  life: 3,
  teaching: 3,
  craft: 2,
  travels: 3,
  songs: 3,
};

/** Something a kind of book could be about; `by` is the first market on the way to a far place. */
interface Topic {
  about: BookTopic;
  share: number;
  by?: number;
}

/** A book that could be written. */
interface Idea {
  kind: BookKind;
  about: BookTopic | null;
  weight: number;
  by: number;
}

/**
 * The books system, last of all each year. At a school that stands a book is written with a chance
 * of 0.02 a year (`book-written`): about a war its realm fought, a ruler it lost, its faith, a craft
 * it knows, a far town that its merchants, its pilgrims or its curious go to, a great plague or its
 * own past, or songs; never twice
 * about the same thing in one place, nor with a title that another book has. An invention made in a
 * realm with a school is written down there at once, with a chance of 0.7. Its author is a
 * scholar of the place, who may write more, or now and then the ruler. Each living copy (3 at most
 * count) is copied with a chance of 0.015 a year for a place at the other end of a trade route, or
 * for another school of the realm; one on a craft comes with a chance of 0.1 a year to a market
 * whose realm does not know it, and teaches it there (`innovation-adopted`, cause
 * `learned-from-book`). Secrets are written about ten times as seldom, and where people print, four
 * times as many copies are made. Whatever destroys a quarter of a place or more burns copies there, and
 * an abandoned place loses all of them: one `library-burned`, which names the books that nobody has
 * any more. Draws come from `ctx.rng("books")`. Build one per run.
 */
export function createBooksSystem(): HistorySystem {
  const R = BOOK_RULES;
  /** Per place, the scholars who wrote there, and how many books each. */
  const scholars = new Map<number, Map<number, number>>();
  /** Per place, the books it has a copy of. */
  const shelves = new Map<number, Set<number>>();
  const titles = new Set<string>();
  const written = new Set<string>();
  /** The events that were looked at for what they burned, and the landmarks for what is a school. */
  let seen = 0;
  let looked = 0;
  const allSchools: number[] = [];

  const shelf = (settlement: number): Set<number> => {
    let set = shelves.get(settlement);
    if (set === undefined) shelves.set(settlement, (set = new Set()));
    return set;
  };

  const copy = (book: Book, settlement: number, from: number): void => {
    book.copies.push({ settlement, from, until: -1 });
    shelf(settlement).add(book.id);
  };

  /** Burns what `cause` destroyed of the books of `settlement`. */
  const burn = (
    ctx: SimContext,
    rng: Prng,
    year: number,
    settlement: number,
    chance: number,
    cause: number,
  ): void => {
    const { books, settlements } = ctx.society.history;
    const mine = shelves.get(settlement);
    if (mine === undefined) return;
    const gone = [...mine].sort((a, b) => a - b).filter(() => rng.chance(chance));
    if (gone.length === 0) return;
    const lost: number[] = [];
    for (const id of gone) {
      mine.delete(id);
      const { copies } = books[id]!;
      copies.find((x) => x.settlement === settlement && x.until < 0)!.until = year;
      if (copies.every((x) => x.until >= 0)) lost.push(id);
    }
    const { province, cell } = settlements[settlement]!;
    const event = ctx.log.add({
      year,
      type: "library-burned",
      province,
      cell,
      realms: [],
      peoples: [],
      settlements: [settlement],
      wars: [],
      provinces: [],
      causes: [{ kind: "event", event: cause }],
      effects: [{ kind: "books", settlement, burned: gone.length, lost }],
      notable: lost.length > 0 || gone.length >= R.notable,
      subjects: lost.slice(0, 3).map((id): Subject => ({ kind: "book", id })),
      actor: -1,
    });
    for (const id of lost) books[id]!.lost = event;
  };

  /** The open routes of the year last asked for, from either end, `nth` in the order of the routes. */
  const roads = { year: -1, from: new Map<number, { a: number; b: number; nth: number }[]>() };
  const roadsFrom = ({ state, society }: SimContext, year: number): (typeof roads)["from"] => {
    if (roads.year === year) return roads.from;
    [roads.year, roads.from] = [year, new Map()];
    const add = (a: number, b: number, nth: number): void => {
      const list = roads.from.get(a);
      if (list === undefined) roads.from.set(a, [{ a, b, nth }]);
      else list.push({ a, b, nth });
    };
    for (const { id, from, to } of society.history.routes) {
      if (state.routeActive[id] !== 1) continue;
      add(from, to, 2 * id);
      add(to, from, 2 * id + 1);
    }
    return roads.from;
  };

  /** What a book written in `settlement` could be about: the weight of each kind is shared out. */
  const ideas = (ctx: SimContext, year: number, settlement: number, realm: number): Idea[] => {
    const { state, society } = ctx;
    const h = society.history;
    const out: Idea[] = [];
    const { province } = h.settlements[settlement]!;
    const fresh = (kind: BookKind, about: BookTopic): boolean =>
      !written.has(`${settlement}:${kind}:${about.kind}:${about.id}`);
    /** Adds the topics, each with its own share, so that they weigh `weight` together. */
    const add = (kind: BookKind, weight: number, topics: Topic[]): void => {
      const left = topics.filter((t) => t.share > 0 && fresh(kind, t.about));
      const sum = left.reduce((a, t) => a + t.share, 0);
      for (const { about, share, by } of left)
        out.push({ kind, about, weight: (weight * share) / sum, by: by ?? -1 });
    };

    const past: Topic[] = [];
    for (let i = h.wars.length - 1; i >= 0; i--) {
      const w = h.wars[i]!;
      if (w.ended < 0 || year - w.ended > R.war.years) continue;
      if (w.attacker === realm || w.defender === realm)
        past.push({ about: { kind: "war", id: w.id }, share: R.war.share });
    }
    for (const e of h.epidemics) {
      if (e.kind !== "great" || e.ended < 0 || year - e.ended > R.plague.years) continue;
      if (e.provinces.includes(province))
        past.push({ about: { kind: "epidemic", id: e.id }, share: R.plague.share });
    }
    if (year - h.realms[realm]!.founded >= R.annals.years)
      past.push({ about: { kind: "realm", id: realm }, share: R.annals.share });
    add("chronicle", R.weights.chronicle, past);

    const late: Topic[] = [];
    for (const r of h.reigns) {
      if (r.realm !== realm || r.end < 0 || year - r.end > R.life.years) continue;
      if (r.end - r.start >= R.life.reign && h.characters.get(r.ruler)!.died === r.end)
        late.push({ about: { kind: "character", id: r.ruler }, share: 1 });
    }
    add("life", R.weights.life, late);

    const faith = state.provinceReligion[province]!;
    const priests = state.realmGovernment[realm] === GOVERNMENT.temple ? R.priests : 1;
    if (faith >= 0)
      add("teaching", R.weights.teaching * priests * reading(ctx, province, year), [
        { about: { kind: "religion", id: faith }, share: 1 },
      ]);

    // A craft is worth a book as long as others do not know it.
    const others = h.realms.filter((r) => state.realmAlive[r.id] === 1);
    const has = (r: number, i: number): boolean => ((state.realmInnovations[r]! >>> i) & 1) === 1;
    const secrets = secretsNow(h);
    add(
      "craft",
      R.weights.craft,
      INNOVATIONS.flatMap((_, i) =>
        has(realm, i)
          ? [
              {
                about: { kind: "innovation" as const, id: i },
                share:
                  others.filter((r) => !has(r.id, i)).length *
                  (((secrets >>> i) & 1) === 1 ? R.secret : 1),
              },
            ]
          : [],
      ),
    );

    // Far places: those that its merchants reach over a few markets, the holy city of its faith
    // and the greatest city that anybody has heard of.
    const goals: Topic[] = [];
    const goal = (to: number, by: number): void => {
      if (state.settlementAlive[to] !== 1 || goals.some((g) => g.about.id === to)) return;
      if (!haveMet(ctx, province, h.settlements[to]!.province, "knowledge", year)) return;
      const far = km(ctx, h.settlements[settlement]!.cell, h.settlements[to]!.cell);
      if (far >= R.travels.km && far <= R.travels.most)
        goals.push({ about: { kind: "settlement", id: to }, share: 1, by });
    };
    const first = new Map<number, number>([[settlement, -1]]);
    let edge = [settlement];
    for (let hop = 0; hop < R.travels.markets && edge.length > 0; hop++) {
      const next: number[] = [];
      const steps = edge.flatMap((a) => roadsFrom(ctx, year).get(a) ?? []);
      for (const { a, b } of steps.sort((x, y) => x.nth - y.nth)) {
        if (first.has(b)) continue;
        first.set(b, hop === 0 ? b : first.get(a)!);
        next.push(b);
      }
      edge = next;
    }
    for (const [to, by] of first) if (by >= 0) goal(to, by);
    const holy = h.religions[faith]?.holySites[0];
    if (holy !== undefined) goal(holy, -1);
    let greatest = -1;
    let most: number = R.travels.great;
    for (let id = 0; id < h.settlements.length; id++) {
      const people = state.settlementPopulation[id]!;
      if (people <= most) continue;
      const there = h.settlements[id]!.province;
      if (state.provinceOwner[there] === realm) continue;
      if (haveHeard(ctx, province, there, "knowledge", year)) [greatest, most] = [id, people];
    }
    if (greatest >= 0) goal(greatest, -1);
    add("travels", R.weights.travels, goals);
    out.push({ kind: "songs", about: null, weight: R.weights.songs, by: -1 });
    return out;
  };

  /** A title that no other book has: which pattern of its kind, and the words in it; or null. */
  const titleFor = (rng: Prng, idea: Idea): { form: number; words: string[] } | null => {
    const forms = TITLE_FORMS[idea.kind];
    const first = rng.int(0, forms - 1);
    for (let i = 0; i < forms; i++) {
      const form = (first + i) % forms;
      const words = idea.about === null ? songWords(rng, form) : [];
      const key = `${idea.kind}:${idea.about?.kind}:${idea.about?.id}:${form}:${words.join()}`;
      if (titles.has(key)) continue;
      titles.add(key);
      return { form, words };
    }
    return null;
  };

  /** A book is written at `school`, the landmark, in `settlement`. */
  const write = (
    ctx: SimContext,
    rng: Prng,
    year: number,
    settlement: number,
    school: number,
    given?: Idea,
  ): void => {
    const { state, society } = ctx;
    const h = society.history;
    const { province, cell } = h.settlements[settlement]!;
    const realm = state.provinceOwner[province]!;
    if (realm < 0) return;
    const people = state.provincePeople[province]!;
    let all = given === undefined ? ideas(ctx, year, settlement, realm) : [given];
    let idea: Idea | undefined;
    let title: ReturnType<typeof titleFor> = null;
    while (title === null && all.length > 0) {
      let at = rng.next() * all.reduce((sum, x) => sum + x.weight, 0);
      idea = all.find((x) => (at -= x.weight) < 0) ?? all.at(-1)!;
      title = titleFor(rng, idea);
      all = all.filter((x) => x !== idea);
    }
    if (title === null || idea === undefined) return;

    const ruler = state.realmRuler[realm] ?? -1;
    const head = h.characters.get(ruler);
    const writer =
      head !== undefined &&
      !isHeld(familyOf(ctx), ruler) &&
      year - head.born >= R.grown &&
      head.traits.some((t) => R.learned.includes(t));
    let local = scholars.get(settlement);
    if (local === undefined) scholars.set(settlement, (local = new Map()));
    const living = [...local.keys()].filter(
      (id) => h.characters.get(id)!.died < 0 && local.get(id)! < R.most,
    );
    const author =
      writer && rng.chance(R.ruler)
        ? ruler
        : living.length > 0 && rng.chance(R.again)
          ? rng.pick(living)
          : makeScholar(ctx, people, province, year);
    if (author !== ruler) local.set(author, (local.get(author) ?? 0) + 1);

    const id = h.books.length;
    const book: Book = {
      id,
      kind: idea.kind,
      author,
      year,
      settlement,
      about: idea.about,
      ...title,
      copies: [{ settlement, from: year, until: -1 }],
      lost: -1,
    };
    h.books.push(book);
    shelf(settlement).add(id);
    if (idea.about !== null)
      written.add(`${settlement}:${idea.kind}:${idea.about.kind}:${idea.about.id}`);
    ctx.log.add({
      year,
      type: "book-written",
      province,
      cell,
      realms: [realm],
      peoples: [],
      settlements: [settlement],
      wars: [],
      provinces: [],
      causes: [
        { kind: "condition", code: "school", province, realm, people: -1, value: school },
        ...originOf(ctx, idea, realm, settlement),
      ],
      effects: [],
      notable: author === ruler,
      subjects: [
        { kind: "character", id: author },
        { kind: "book", id },
      ],
      actor: author,
    });
  };

  return {
    name: "books",
    every: 1,
    step(ctx, year) {
      const { state, society } = ctx;
      const h = society.history;
      const rng = ctx.rng("books");

      // What burned this year, and what was left behind.
      const { events } = ctx.log;
      const from = seen;
      seen = events.length;
      const inventions: { realm: number; id: number }[] = [];
      for (let i = from; i < seen; i++) {
        const e = events.get(i)!;
        if (e.type === "innovation-appeared")
          for (const f of e.effects)
            if (f.kind === "innovation" && INNOVATIONS[f.innovation]!.secret !== true)
              inventions.push({ realm: f.realm, id: f.innovation });
        if (h.books.length > 0) {
          for (const f of e.effects) {
            const share = burnedShare(f);
            if (share >= R.burns.least && f.kind === "damage")
              burn(ctx, rng, year, f.settlement, share * R.burns.chance, i);
          }
          if (e.type === "settlement-abandoned") burn(ctx, rng, year, e.settlements[0]!, 1, i);
        }
      }

      // New books, and copies for other places.
      for (; looked < h.landmarks.length; looked++)
        if (h.landmarks[looked]!.kind === "school") allSchools.push(looked);
      const schools = new Map<number, { realm: number; id: number }>();
      for (const id of allSchools) {
        if (state.landmarkState[id] !== LANDMARK_STATE.standing) continue;
        const { settlement, province } = h.landmarks[id]!;
        schools.set(settlement, { realm: state.provinceOwner[province]!, id });
      }
      /** Whether people print in a place. */
      const prints = (settlement: number): boolean =>
        knows(state, state.provinceOwner[h.settlements[settlement]!.province]!, "printing-press");
      for (const [settlement, { id }] of schools)
        if (
          rng.chance(
            R.writes *
              (prints(settlement) ? R.printed.writes : 1) *
              reading(ctx, h.settlements[settlement]!.province, year),
          )
        )
          write(ctx, rng, year, settlement, id);
      for (const i of inventions)
        for (const [settlement, { id, realm }] of schools)
          if (realm === i.realm && rng.chance(R.invention)) {
            const about = { kind: "innovation" as const, id: i.id };
            write(ctx, rng, year, settlement, id, { kind: "craft", about, weight: 1, by: -1 });
          }
      if (h.books.length === 0) return;

      /** Where a copy may go to from each place that has books. */
      const ways = new Map<number, number[]>();
      const way = (a: number, b: number): void => {
        if (!shelves.has(a)) return;
        const list = ways.get(a);
        if (list === undefined) ways.set(a, [b]);
        else list.push(b);
      };
      for (const r of h.routes) {
        if (state.routeActive[r.id] !== 1) continue;
        if (!shelves.has(r.from) && !shelves.has(r.to)) continue;
        const [from, to] = [h.settlements[r.from]!.province, h.settlements[r.to]!.province];
        if (!haveMet(ctx, from, to, "knowledge", year)) continue;
        way(r.from, r.to);
        way(r.to, r.from);
      }
      const schoolsOf = new Map<number, number[]>();
      for (const [a, { realm }] of schools) {
        const list = schoolsOf.get(realm);
        if (list === undefined) schoolsOf.set(realm, [a]);
        else list.push(a);
      }
      for (const [a, { realm }] of schools)
        for (const b of realm < 0 ? [] : schoolsOf.get(realm)!) if (a !== b) way(a, b);
      /** Whether the realm of a place could learn craft `i` there. */
      const lacks = (settlement: number, i: number): boolean => {
        const realm = state.provinceOwner[h.settlements[settlement]!.province]!;
        return realm >= 0 && canLearn(ctx, realm, i);
      };
      for (const book of h.books) {
        if (book.lost >= 0) continue;
        const have = book.copies.filter((x) => x.until < 0);
        const free = (s: number): boolean =>
          shelves.get(s)?.has(book.id) !== true &&
          state.settlementAlive[s] === 1 &&
          state.settlementRole[s]! >= 1;
        // A craft is wanted most where nobody knows it.
        const craft = book.about?.kind === "innovation" ? book.about.id : -1;
        if (craft >= 0 && rng.chance(R.wanted)) {
          const to = have
            .flatMap((x) => ways.get(x.settlement) ?? [])
            .filter((s) => free(s) && lacks(s, craft));
          if (to.length > 0) {
            const settlement = rng.pick(to);
            copy(book, settlement, year);
            const realm = state.provinceOwner[h.settlements[settlement]!.province]!;
            const { province } = h.settlements[settlement]!;
            const read: Cause = {
              kind: "condition",
              code: "learned-from-book",
              province,
              realm,
              people: -1,
              value: book.id,
            };
            learn(ctx, realm, craft, settlement, read, year);
            continue;
          }
        }
        const often = have.some((x) => prints(x.settlement)) ? R.printed.copied : 1;
        if (!rng.chance(R.copied * often * Math.min(R.counted, have.length))) continue;
        const to = (ways.get(rng.pick(have).settlement) ?? []).filter(free);
        if (to.length > 0) copy(book, rng.pick(to), year);
      }
    },
  };
}

/** The events that a book can go back to, by what it is about. */
const ORIGINS = {
  war: new Set<EventType>(["peace"]),
  character: new Set<EventType>(["succession", "head-chosen"]),
  epidemic: new Set<EventType>(["epidemic-ended"]),
  settlement: new Set<EventType>(["route-opened", "religion-founded"]),
};

/** The event that a book goes back to: its war's peace, its ruler's death, the way opened there. */
function originOf(
  ctx: SimContext,
  { about, by }: Idea,
  realm: number,
  settlement: number,
): Cause[] {
  if (about === null || about.kind === "religion" || about.kind === "realm") return [];
  const { kind, id } = about;
  const names = (e: HistoryEvent): boolean =>
    e.subjects.some((s) => s.kind === kind && s.id === id);
  const origin = (): HistoryEvent | undefined => {
    switch (kind) {
      case "war":
        return latestEvent(ctx.log, ORIGINS.war, (e) => e.wars.includes(id));
      case "character": {
        const { died } = ctx.society.history.characters.get(id)!;
        return latestEvent(ctx.log, ORIGINS.character, (e) => e.year === died && names(e));
      }
      case "epidemic":
        return latestEvent(ctx.log, ORIGINS.epidemic, names);
      case "innovation":
        return latestLearning(ctx, id, realm);
      case "settlement":
        return latestEvent(ctx.log, ORIGINS.settlement, (e) =>
          e.type === "route-opened"
            ? e.settlements.includes(by) && e.settlements.includes(settlement)
            : by < 0 && e.settlements.includes(id),
        );
    }
  };
  const event = origin()?.id;
  return event === undefined ? [] : [{ kind: "event", event }];
}

/** The share of a place that an effect destroyed, 0 for any other effect. */
const burnedShare = (f: Effect): number => (f.kind === "damage" ? f.share : 0);

const THINGS = conceptsOf("noun", ["animal", "plant", "landform", "water", "divine"]);
const LOOKS = conceptsOf("adjective", ["colour", "quality"]);

/** The words in the title of a book of songs: two things, or what a thing is like and the thing. */
function songWords(rng: Prng, form: number): string[] {
  const thing = rng.pick(THINGS).id;
  if (form > 0) return [rng.pick(LOOKS).id, thing];
  let other = thing;
  while (other === thing) other = rng.pick(THINGS).id;
  return [thing, other];
}
