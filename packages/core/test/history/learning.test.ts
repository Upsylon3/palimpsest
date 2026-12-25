import { describe, expect, it } from "vitest";
import { checkHistoryInvariants } from "../../src/history/invariants";
import { stateAt } from "../../src/history/state";
import { bookTitle } from "../../src/text/books";
import { generateWorld } from "../../src/world/generate";

describe("schools", () => {
  it("go up in the largest city of a rich realm without one, and help it to new crafts", () => {
    const w = generateWorld({ seed: "isle-10", size: "tiny", historyYears: 2500 });
    expect(checkHistoryInvariants(w)).toEqual([]);
    const h = w.society.history;
    const begun = h.events.filter(
      (e) =>
        e.type === "landmark-begun" &&
        e.causes.some((c) => c.kind === "condition" && c.code === "rich-city"),
    );
    expect(begun.length).toBeGreaterThan(1);
    for (const e of begun) {
      const s = stateAt(h, e.year);
      const [realm, city] = [e.realms[0]!, e.settlements[0]!];
      expect(s.settlementRole[city]).toBe(2);
      const others = h.settlements.filter(
        (x) => s.settlementAlive[x.id] === 1 && s.provinceOwner[x.province] === realm,
      );
      const most = Math.max(...others.map((x) => s.settlementPopulation[x.id]!));
      expect(s.settlementPopulation[city]).toBeGreaterThan(0.7 * most);
    }
    const taught = h.events
      .filter((e) => e.type.startsWith("innovation"))
      .flatMap((e) =>
        e.causes.flatMap((c) =>
          c.kind === "condition" && c.code === "school"
            ? [{ e, school: h.landmarks[c.value]! }]
            : [],
        ),
      );
    expect(taught.length).toBeGreaterThan(3);
    for (const { e, school } of taught) {
      expect(school.kind).toBe("school");
      // Won in the very year, its teachers teach the new lord.
      const owners = [e.year - 1, e.year].map((y) => stateAt(h, y).provinceOwner[school.province]);
      expect(owners).toContain(e.realms[0]);
    }
  });
});

describe("books", () => {
  it("are written at schools, copied elsewhere and lost with the places that held them", () => {
    const w = generateWorld({ seed: "isle-10", size: "tiny", historyYears: 2500 });
    const h = w.society.history;
    expect(h.books.length).toBeGreaterThan(20);
    expect(new Set(h.books.map((b) => bookTitle(w, b.id))).size).toBeGreaterThan(
      0.95 * h.books.length,
    );
    for (const e of h.events.filter((x) => x.type === "book-written")) {
      const book = h.books[e.subjects[1]!.id]!;
      const [why] = e.causes;
      if (why?.kind !== "condition") throw new Error("no school");
      expect([book.year, book.settlement]).toEqual([e.year, h.landmarks[why.value]!.settlement]);
    }
    expect(h.books.some((b) => b.copies.length > 2)).toBe(true);
    // Every copy that is gone went with an event at its place, and the last one says so.
    for (const e of h.events.filter((x) => x.type === "library-burned")) {
      const [f] = e.effects;
      if (f?.kind !== "books") throw new Error("nothing burned");
      const gone = h.books.filter((b) =>
        b.copies.some((c) => c.settlement === f.settlement && c.until === e.year),
      );
      expect(gone.length).toBeGreaterThanOrEqual(f.burned);
      for (const id of f.lost) expect(h.books[id]!.lost).toBe(e.id);
    }
    expect(h.books.filter((b) => b.lost >= 0).length).toBeGreaterThan(0);
  });
});
