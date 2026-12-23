// @vitest-environment jsdom
import {
  findStories,
  generateWorld,
  stateAt,
  storyTitle,
  type Stories,
  type World,
} from "@palimpsest/core";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { rankRows } from "../../src/ui/pages/summary.js";
import { WorldPage } from "../../src/ui/pages/WorldPage.js";
import { buildWorldIndex, type WorldIndex } from "../../src/worker/index-build.js";

let world: World;
let index: WorldIndex;
let stories: Stories;

beforeAll(() => {
  world = generateWorld({ seed: "pages", size: "tiny", historyYears: 1500 });
  index = buildWorldIndex(world);
  stories = findStories(world);
});

afterEach(cleanup);

const page = (year: number, onStory: (stop: number) => void = () => {}) =>
  render(
    <WorldPage
      world={world}
      index={index}
      stories={stories}
      onStory={onStory}
      state={stateAt(world.society.history, year)}
      entity={{ kind: "world", id: 0 }}
    />,
  );

test("year 0 reads as empty, not broken", () => {
  page(0);
  const summary = screen.getByRole("region", { name: "The world in Year 0" });
  expect(summary.textContent).toContain("No realms yet");
  expect(summary.textContent).toContain("No wars under way");
  expect(summary.textContent).toContain("No epidemic");
  expect(summary.textContent).not.toMatch(/NaN|undefined/);
  expect(screen.queryByRole("table", { name: "Realms ranked" })).toBeNull();
});

test("a story is listed from its last year on and opens the tour; before, it is only counted", () => {
  const { tour } = stories;
  const last = tour.at(-1)!;
  const onStory = vi.fn();
  const list = () => screen.getByRole("region", { name: "Its stories" });
  const { unmount } = page(last.to - 1, onStory);
  expect(list().textContent).not.toContain(storyTitle(world, last));
  expect(list().textContent).toMatch(/still to come|None of them has happened yet/);
  unmount();
  page(last.to, onStory);
  fireEvent.click(within(list()).getByRole("button", { name: storyTitle(world, last) }));
  expect(onStory).toHaveBeenCalledWith(tour.length - 1);
});

test("the table sorts", () => {
  const years = world.society.history.years;
  page(years);
  const table = screen.getByRole("table", { name: "Realms ranked" });
  const rows = rankRows(world, stateAt(world.society.history, years));
  expect(rows.length).toBeGreaterThan(2);
  const people = within(table).getByRole("button", { name: "People" });
  const header = people.closest("th")!;
  const order = (): string[] =>
    within(table)
      .getAllByRole("row")
      .slice(1)
      .map((r) => r.getAttribute("data-realm")!);
  const by = (sign: number): string[] =>
    [...rows]
      .sort((a, b) => sign * (b.people - a.people) || a.realm - b.realm)
      .map((r) => String(r.realm));
  fireEvent.click(people);
  expect(header.getAttribute("aria-sort")).toBe("descending");
  expect(order()).toEqual(by(1));
  fireEvent.click(people);
  expect(header.getAttribute("aria-sort")).toBe("ascending");
  expect(order()).toEqual(by(-1));
  // Only the sorted column says how it is sorted.
  const land = within(table).getByRole("button", { name: "Provinces" }).closest("th")!;
  expect(land.getAttribute("aria-sort")).toBe("none");
});
