// @vitest-environment jsdom
import { generateWorld, houseName, stateAt, type EntityRef, type World } from "@palimpsest/core";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { CARD_DELAY_MS, CardReader } from "../../src/ui/HoverCard.js";
import { cardText } from "../../src/ui/pages/card.js";
import { titleOf } from "../../src/ui/pages/facts/index.js";
import type { Reader } from "../../src/ui/reader.js";
import { Sentence } from "../../src/ui/Sentence.js";
import { buildWorldIndex, type WorldIndex } from "../../src/worker/index-build.js";

let world: World;
let index: WorldIndex;

beforeAll(() => {
  world = generateWorld({ seed: "e2e-history", size: "tiny" });
  index = buildWorldIndex(world);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("a ruler's card", () => {
  const h = world.society.history;
  const state = stateAt(h, h.years);
  const ruler = h.realms
    .filter((r) => state.realmAlive[r.id] === 1)
    .map((r) => state.realmRuler[r.id] ?? -1)
    .find((c) => c >= 0 && h.characters.get(c)!.dynasty >= 0);
  expect(ruler, "a living realm's ruler with a house").toBeDefined();
  const text = cardText(world, index, state, { kind: "character", id: ruler! });
  const house = houseName(world, h.characters.get(ruler!)!.dynasty);
  expect(text).toMatch(/^.+ · .+ of .+ since Year \d+ · .+$/);
  expect(text.toLowerCase().endsWith(` · ${house.toLowerCase()}`)).toBe(true);
});

test("a faith's and a people's card count their provinces", () => {
  const h = world.society.history;
  const state = stateAt(h, h.years);
  const count = (of: Int32Array, id: number): string => {
    const n = of.filter((x) => x === id).length;
    return `${n} ${n === 1 ? "province" : "provinces"}`;
  };
  const faith = state.provinceReligion.find((r) => r >= 0)!;
  const people = state.provincePeople.find((p) => p >= 0)!;
  const faithCard = cardText(world, index, state, { kind: "religion", id: faith });
  const peopleCard = cardText(world, index, state, { kind: "people", id: people });
  // And what the faith asks for.
  expect(faithCard).toContain(` · ${count(state.provinceReligion, faith)} · `);
  expect(faithCard).toMatch(/dead/);
  expect(peopleCard.endsWith(` · ${count(state.provincePeople, people)}`), peopleCard).toBe(true);
});

test("a realm not yet founded", () => {
  const h = world.society.history;
  const r = h.realms.find((x) => x.founded > 0)!;
  const ref: EntityRef = { kind: "realm", id: r.id };
  expect(cardText(world, index, stateAt(h, 0), ref)).toBe(
    `${titleOf(world, ref, 0)} · founded in Year ${r.founded}`,
  );
});

test("shows after 400 ms and hides on leave", () => {
  vi.useFakeTimers();
  const base: Reader = {
    open: () => {},
    hover: vi.fn(),
    unhover: vi.fn(),
    goToYear: () => {},
    show: () => {},
    chip: () => null,
  };
  const ref: EntityRef = { kind: "realm", id: 3 };
  const { rerender } = render(
    <CardReader base={base} text={() => "Bomemä · empire"}>
      <Sentence parts={["The realm of ", { ref, text: "Bomemä" }]} />
    </CardReader>,
  );
  const link = screen.getByRole("link", { name: "Bomemä" });
  fireEvent.pointerEnter(link);
  expect(base.hover).toHaveBeenCalledTimes(1);
  act(() => vi.advanceTimersByTime(CARD_DELAY_MS - 1));
  expect(screen.queryByRole("tooltip")).toBeNull();
  act(() => vi.advanceTimersByTime(1));
  const card = screen.getByRole("tooltip");
  expect(card.textContent).toBe("Bomemä · empire");
  expect(link.getAttribute("aria-describedby")).toBe(card.id);
  fireEvent.pointerLeave(link);
  expect(screen.queryByRole("tooltip")).toBeNull();
  expect(link.hasAttribute("aria-describedby")).toBe(false);
  expect(base.unhover).toHaveBeenCalledTimes(1);
  // A link that goes while the pointer rests on it (a new page, a new legend) lets go too, and its
  // card never shows.
  fireEvent.pointerEnter(screen.getByRole("link", { name: "Bomemä" }));
  rerender(
    <CardReader base={base} text={() => "Bomemä · empire"}>
      <Sentence parts={["Nothing here."]} />
    </CardReader>,
  );
  expect(base.unhover).toHaveBeenCalledTimes(2);
  act(() => vi.advanceTimersByTime(CARD_DELAY_MS));
  expect(screen.queryByRole("tooltip")).toBeNull();
});
