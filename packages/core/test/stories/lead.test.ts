import { describe, expect, it } from "vitest";
import { stateAt } from "../../src/history/state";
import { findStories } from "../../src/stories/find";
import { leadOf } from "../../src/stories/lead";
import { isYearPart, type SentencePart } from "../../src/text/entity";
import { generateWorld } from "../../src/world/generate";

const world = generateWorld({ seed: "pages", size: "tiny", historyYears: 1500 });
const h = world.society.history;
const { findings } = findStories(world);

const textOf = (parts: readonly SentencePart[] | null): string =>
  (parts ?? []).map((p) => (typeof p === "string" ? p : p.text)).join("");

describe("what a page says first", () => {
  it("tells only what has happened by the year on the map", () => {
    expect(findings.some((f) => f.known > f.to)).toBe(true);
    let told = 0;
    for (const f of findings) {
      const page = (year: number): SentencePart[] =>
        leadOf(world, [f], f.subject, stateAt(h, year)).unusual.flat();
      if (f.known > 0) expect(page(f.known - 1), f.detector).toEqual([]);
      const text = page(f.known);
      const years = text.flatMap((p) => (typeof p !== "string" && isYearPart(p) ? p.year : []));
      expect(Math.max(0, ...years), textOf(text)).toBeLessThanOrEqual(f.known);
      if (text.length > 0) told++;
    }
    expect(told).toBeGreaterThan(findings.length / 2);
  });

  it("says of an ordinary town what it is, and no more", () => {
    const now = stateAt(h, h.years);
    const town = h.settlements.find(
      (s) =>
        now.settlementAlive[s.id] === 1 &&
        now.settlementRole[s.id] === 1 &&
        now.provinceOwner[s.province]! >= 0 &&
        !findings.some((f) => f.subject.kind === "settlement" && f.subject.id === s.id),
    )!;
    const lead = leadOf(world, findings, { kind: "settlement", id: town.id }, now);
    expect(textOf(lead.what)).toMatch(/^\S+ is a town of [\d,]+ people in the .+\.$/);
    expect(lead.unusual).toEqual([]);
  });
});
