import { peopleConcepts } from "../peoples/concepts";
import type { Prng } from "../rng/prng";
import { makeScholar } from "./characters";
import { INNOVATIONS, learnFromBook } from "./innovations";
import { LANDMARK_STATE } from "./landmarks";
import type { HistorySystem, SimContext } from "./simulate";
import { seaPorts } from "./trade";
import {
  GOVERNMENT,
  type Book,
  type BookKind,
  type BookTopic,
  type Effect,
  type Subject,
  type Trait,
} from "./types";

/** Who writes books, what they are about, how they travel and how they burn. */
export const BOOK_RULES = {
  /** The yearly chance that a book is written at a school that stands. */
  writes: 0.02,
  /** The chance that the ruler wrote it, one of these. */
  ruler: 0.1,
  learned: ["diligent", "pious", "just"] as readonly Trait[],
  /** ...else that a living scholar of the place wrote it, who wrote fewer than so many. */
  again: 0.6,
  most: 5,
  /** How likely each topic is, for each thing it could be about: at most so many years ago. */
  war: { weight: 3, years: 30 },
  life: { weight: 2, years: 40, reign: 15 },
  faith: { weight: 1.5, priests: 3 },
  craft: { weight: 2 },
  travels: { weight: 1.5, km: 500 },
  annals: { weight: 1, years: 100 },
  plague: { weight: 1.5, years: 30 },
  songs: { weight: 2 },
  /** The yearly chance per living copy (so many count) that one more is made elsewhere. */
  copied: 0.015,
  counted: 3,
  /** The chance that a book on a craft teaches it to the realm that a copy comes to. */
  teaches: 0.5,
  /** Whatever destroys this share of a place burns each copy there, with the chance of its share. */
  burns: { least: 0.25, chance: 0.9 },
  /** The loss of so many copies at once is notable, as is that of a last copy. */
  notable: 5,
} as const;

/** How many patterns the titles of each kind of book have (`bookTitle` in `text/books.ts`). */
export const TITLE_FORMS: Readonly<Record<BookKind, number>> = {
  chronicle: 2,
  life: 3,
  teaching: 3,
  craft: 2,
  travels: 3,
  songs: 3,
};

/** A book that could be written. */
interface Idea {
  kind: BookKind;
  about: BookTopic | null;
  weight: number;
}

/**
 * The books system, last of all each year. At a school that stands a book is written with a chance
 * of 0.02 a year (`book-written`): about a war its realm fought, a ruler it lost, its faith, a craft
 * it knows, a far town its merchants go to, a great plague or its own past, or songs; never twice
 * about the same thing in one place, nor with a title that another book has. Its author is a
 * scholar of the place, who may write more, or now and then the ruler. Each living copy (3 at most
 * count) is copied with a chance of 0.015 a year for a place at the other end of a trade route, or
 * for another school of the realm; a book on a craft may teach it there (`innovation-adopted`,
 * cause `learned-from-book`). Whatever destroys a quarter of a place or more burns copies there, and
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
  /** The events that were looked at for what they burned. */
  let seen = 0;

  const shelf = (settlement: number): Set<number> => {
    let set = shelves.get(settlement);
    if (set === undefined) shelves.set(settlement, (set = new Set()));
    return set;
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
    const mine = shelf(settlement);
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

  /** What a book written in `settlement` could be about. */
  const ideas = (ctx: SimContext, year: number, settlement: number, realm: number): Idea[] => {
    const { state, society, world } = ctx;
    const h = society.history;
    const out: Idea[] = [];
    const { province } = h.settlements[settlement]!;
    const add = (kind: BookKind, weight: number, about: BookTopic | null): void => {
      if (about === null || !written.has(`${settlement}:${kind}:${about.kind}:${about.id}`))
        out.push({ kind, about, weight });
    };
    for (let i = h.wars.length - 1; i >= 0; i--) {
      const w = h.wars[i]!;
      if (w.ended < 0 || year - w.ended > R.war.years) continue;
      if (w.attacker === realm || w.defender === realm)
        add("chronicle", R.war.weight, { kind: "war", id: w.id });
    }
    for (const r of h.reigns) {
      if (r.realm !== realm || r.end < 0 || year - r.end > R.life.years) continue;
      if (r.end - r.start >= R.life.reign && h.characters[r.ruler]!.died === r.end)
        add("life", R.life.weight, { kind: "character", id: r.ruler });
    }
    const faith = state.provinceReligion[province]!;
    if (faith >= 0) {
      const priests = state.realmGovernment[realm] === GOVERNMENT.temple ? R.faith.priests : 1;
      add("teaching", R.faith.weight * priests, { kind: "religion", id: faith });
    }
    const known = INNOVATIONS.map((_, i) => i).filter(
      (i) => ((state.realmInnovations[realm]! >>> i) & 1) === 1,
    );
    for (const i of known)
      add("craft", R.craft.weight / known.length, { kind: "innovation", id: i });
    const { km } = seaPorts(world);
    for (const r of h.routes) {
      if (state.routeActive[r.id] !== 1 || (r.from !== settlement && r.to !== settlement)) continue;
      const far = r.from === settlement ? r.to : r.from;
      if (km(province, h.settlements[far]!.province) >= R.travels.km)
        add("travels", R.travels.weight, { kind: "settlement", id: far });
    }
    if (year - h.realms[realm]!.founded >= R.annals.years)
      add("chronicle", R.annals.weight, { kind: "realm", id: realm });
    for (const e of h.epidemics) {
      if (e.great && e.ended >= 0 && year - e.ended <= R.plague.years && e.provinces.has(province))
        add("chronicle", R.plague.weight, { kind: "epidemic", id: e.id });
    }
    add("songs", R.songs.weight, null);
    return out;
  };

  const write = (ctx: SimContext, rng: Prng, year: number, settlement: number): void => {
    const { state, society } = ctx;
    const h = society.history;
    const { province, cell } = h.settlements[settlement]!;
    const realm = state.provinceOwner[province]!;
    if (realm < 0) return;
    const all = ideas(ctx, year, settlement, realm);
    let at = rng.next() * all.reduce((sum, x) => sum + x.weight, 0);
    const idea = all.find((x) => (at -= x.weight) < 0) ?? all.at(-1)!;
    const people = state.provincePeople[province]!;
    // A title that no other book has, in one of the patterns of its kind.
    const forms = TITLE_FORMS[idea.kind];
    const first = rng.int(0, forms - 1);
    let form = -1;
    let words: string[] = [];
    for (let i = 0; i < forms && form < 0; i++) {
      const f = (first + i) % forms;
      const w = idea.about === null ? peopleConcepts(ctx, people, rng) : [];
      const key = `${idea.kind}:${idea.about?.kind}:${idea.about?.id}:${f}:${w.join()}`;
      if (titles.has(key)) continue;
      titles.add(key);
      form = f;
      words = w;
    }
    if (form < 0) return;

    const ruler = state.realmRuler[realm] ?? -1;
    const traits = h.characters[ruler]?.traits ?? [];
    let local = scholars.get(settlement);
    if (local === undefined) scholars.set(settlement, (local = new Map()));
    const living = [...local.keys()].filter(
      (id) => h.characters[id]!.died < 0 && local.get(id)! < R.most,
    );
    const author =
      traits.some((t) => R.learned.includes(t)) &&
      idea.about?.id !== ruler &&
      rng.chance(R.ruler)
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
      form,
      words,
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
      causes: [],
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
      if (h.books.length > 0) {
        for (let i = from; i < seen; i++) {
          const e = events[i]!;
          for (const f of e.effects) {
            const share = burnedShare(f);
            if (share >= R.burns.least && f.kind === "damage")
              burn(ctx, rng, year, f.settlement, share * R.burns.chance, i);
          }
          if (e.type === "settlement-abandoned") burn(ctx, rng, year, e.settlements[0]!, 1, i);
        }
      }

      // New books, and copies for other places.
      const schools = new Map<number, number>();
      for (const l of h.landmarks) {
        if (l.kind !== "school" || state.landmarkState[l.id] !== LANDMARK_STATE.standing) continue;
        schools.set(l.settlement, state.provinceOwner[l.province]!);
      }
      for (const settlement of schools.keys())
        if (rng.chance(R.writes)) write(ctx, rng, year, settlement);
      if (h.books.length === 0) return;

      const ways = new Map<number, number[]>();
      const way = (a: number, b: number): void => {
        const list = ways.get(a);
        if (list === undefined) ways.set(a, [b]);
        else list.push(b);
      };
      for (const r of h.routes) {
        if (state.routeActive[r.id] !== 1) continue;
        way(r.from, r.to);
        way(r.to, r.from);
      }
      for (const [a, realm] of schools)
        for (const [b, other] of schools) if (a !== b && realm >= 0 && realm === other) way(a, b);
      for (const book of h.books) {
        if (book.lost >= 0) continue;
        const have = book.copies.filter((x) => x.until < 0);
        if (!rng.chance(R.copied * Math.min(R.counted, have.length))) continue;
        const source = rng.pick(have).settlement;
        const to = (ways.get(source) ?? []).filter(
          (s) => !shelf(s).has(book.id) && state.settlementRole[s]! >= 1,
        );
        if (to.length === 0) continue;
        const settlement = rng.pick(to);
        book.copies.push({ settlement, from: year, until: -1 });
        shelf(settlement).add(book.id);
        if (book.about?.kind !== "innovation" || !rng.chance(R.teaches)) continue;
        const realm = state.provinceOwner[h.settlements[settlement]!.province]!;
        if (realm >= 0) learnFromBook(ctx, realm, book.about.id, book.id, settlement, year);
      }
    },
  };
}

/** The share of a place that an effect destroyed, 0 for any other effect. */
const burnedShare = (f: Effect): number => (f.kind === "damage" ? f.share : 0);
