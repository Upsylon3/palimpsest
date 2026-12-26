import { conceptById } from "../language/concepts";
import type { Book, BookKind, War } from "../history/types";
import type { World } from "../world/types";
import { displayName, warGoalName, type EntityRef } from "./entity";
import { nth } from "./parts";

/** Words that stay small inside a title. */
const SMALL = new Set(["the", "of", "for", "and", "to", "in", "on", "with", "a", "between"]);

/** A phrase written as part of a title: "the war for Dweled" gives "the War for Dweled". */
const titled = (phrase: string): string =>
  phrase
    .split(" ")
    .map((w) => (SMALL.has(w) ? w : w.slice(0, 1).toUpperCase() + w.slice(1)))
    .join(" ");

/** What a book of each kind is, as its page says it. */
export const BOOK_WORDS: Readonly<Record<BookKind, string>> = {
  chronicle: "a chronicle",
  life: "the life of a ruler",
  teaching: "a book of faith",
  craft: "a book on a craft",
  travels: "a book of travels",
  songs: "a book of songs",
};

/** What a book is about, as it was called in the year the book was written. */
function topicOf(world: World, book: Book): string {
  const { about, year } = book;
  if (about === null) return "";
  if (about.kind === "war") {
    const war = world.society.history.wars[about.id]!;
    // A war for a throne or for freedom does not say whose.
    const whose = war.goalKind === "succession" || war.goalKind === "independence";
    const same = (w: War): boolean =>
      whose
        ? w.goalKind === war.goalKind && w.defender === war.defender
        : w.goal[0] === war.goal[0] &&
          w.good === war.good &&
          (w.goalKind === "holy-war") === (war.goalKind === "holy-war");
    const before = world.society.history.wars.filter((w) => w.id < war.id && same(w)).length;
    const words = warGoalName(world, war, year);
    const counted = before === 0 ? words : words.replace(/^the /, `the ${nth(before + 1)} `);
    return whose
      ? `${counted} in the ${displayName(world, { kind: "realm", id: war.defender }, year)}`
      : counted;
  }
  const name = displayName(world, about satisfies EntityRef, year);
  return about.kind === "realm" ? `the ${name}` : name;
}

/** How the titles of each kind of book are made, `TITLE_FORMS` of them each. */
const PATTERNS: Readonly<Record<BookKind, readonly ((topic: string, book: Book) => string)[]>> = {
  chronicle: [
    (t, b) => (b.about?.kind === "realm" ? `The Annals of ${t}` : t),
    (t, b) => (b.about?.kind === "realm" ? `The Years of ${t}` : `A History of ${t}`),
  ],
  life: [(t) => `The Life of ${t}`, (t) => `The Deeds of ${t}`, (t) => `The Reign of ${t}`],
  teaching: [(t) => `On ${t}`, (t) => `Questions on ${t}`, (t) => `In Praise of ${t}`],
  craft: [(t) => `On ${t}`, (t) => `The Craft of ${t}`, (t) => `The Uses of ${t}`],
  travels: [(t) => `A Journey to ${t}`, (t) => `The Road to ${t}`, (t) => `The Wonders of ${t}`],
  songs: [
    (_, b) => `The ${b.words[0]!} and the ${b.words[1]!}`,
    (_, b) => `Songs of the ${b.words[0]!} ${b.words[1]!}`,
    (_, b) => `The ${b.words[0]!} ${b.words[1]!}`,
  ],
};

/** A book's title: "The War for Dweled", "The Life of Oru II", "The Wolf and the River". */
export function bookTitle(world: World, id: number, fallback = "a book"): string {
  const book = id < 0 ? undefined : world.society.history.books[id];
  if (book === undefined) return fallback;
  const words = book.words.map((w) => conceptById(w).gloss);
  const title = titled(PATTERNS[book.kind][book.form]!(topicOf(world, book), { ...book, words }));
  return title.slice(0, 1).toUpperCase() + title.slice(1);
}
