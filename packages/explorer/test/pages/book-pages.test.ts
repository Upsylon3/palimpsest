import {
  bookTitle,
  generateWorld,
  stateAt,
  type EntityRef,
  type SentencePart,
} from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { keyFacts, STATUS_LABEL, type Fact } from "../../src/ui/pages/facts/index.js";
import { libraryOf } from "../../src/ui/pages/facts/book.js";
import { search } from "../../src/ui/search-index.js";
import { buildWorldIndex } from "../../src/worker/index-build.js";

const world = generateWorld({ seed: "isle-10", size: "tiny", historyYears: 2500 });
const index = buildWorldIndex(world);
const h = world.society.history;
const factsAt = (ref: EntityRef, year: number): Fact[] =>
  keyFacts(world, index, ref, stateAt(h, year));
const linked = (facts: Fact[], label: string): number[] =>
  (facts.find((f) => f.label === label)?.value ?? []).flatMap((p) =>
    typeof p !== "string" && "ref" in p ? [p.ref.id] : [],
  );
const textOf = (parts: readonly SentencePart[]): string =>
  parts.map((p) => (typeof p === "string" ? p : p.text)).join("");

describe("books", () => {
  it("have a page, and are named on those of their author, their town and their subject", () => {
    const b = h.books.find((x) => x.about?.kind === "war" && x.copies.length > 1)!;
    const at = (kind: EntityRef["kind"], id: number, year = b.year): Fact[] =>
      factsAt({ kind, id }, year);
    const facts = at("book", b.id);
    expect(linked(facts, "Written")).toEqual([b.author, b.settlement]);
    expect(linked(facts, "About")).toEqual([b.about!.id]);
    expect(linked(facts, "Copies in")).toEqual([b.settlement]);
    expect(linked(at("book", b.id, b.copies[1]!.from), "Copies in")).toContain(
      b.copies[1]!.settlement,
    );
    expect(linked(at("character", b.author), "Wrote")).toContain(b.id);
    expect(libraryOf(world, b.settlement, b.year)).toContain(b);
    expect(textOf(at("settlement", b.settlement).find((f) => f.label === "Library")!.value)).toBe(
      `${libraryOf(world, b.settlement, b.year).length} books`.replace(/^1 books/, "1 book"),
    );
    expect(linked(at("war", b.about!.id), "Books about it")).toContain(b.id);
    expect(textOf(at("book", b.id, b.year - 1)[0]!.value)).toMatch(/^Not yet written/);
  });

  it("say when nobody has them any more, and are found by title and by kind", () => {
    const lost = h.books.find((x) => x.lost >= 0)!;
    const [status] = factsAt({ kind: "book", id: lost.id }, h.years);
    expect(status!.label).toBe(STATUS_LABEL);
    expect(textOf(status!.value)).toBe(`Lost since Year ${h.events.get(lost.lost)!.year}`);
    // Also those whose title holds the word for a kind, as "On the Stone Castle" does.
    for (const { id } of h.books) {
      const hits = search(index, world, bookTitle(world, id).replace(/^The /, ""), h.years, 50);
      expect(hits.map((x) => x.ref)).toContainEqual({ kind: "book", id });
    }
    const all = search(index, world, "books", h.years).map((x) => h.books[x.ref.id]!);
    const have = all.map((x) => x.copies.filter((c) => c.until < 0).length);
    expect(have.length).toBeGreaterThan(5);
    expect(have).toEqual([...have].sort((a, b) => b - a));
  });
});
