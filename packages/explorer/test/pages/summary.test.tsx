// @vitest-environment jsdom
import {
  displayName,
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
  world = generateWorld({ seed: "pages-3", size: "tiny", historyYears: 1500 });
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

const records = () => screen.getByRole("region", { name: /^Record holders/ });

test("year 0 reads as empty, not broken", () => {
  page(0);
  const summary = screen.getByRole("region", { name: "The world in Year 0" });
  expect(summary.textContent).toContain("No wars under way");
  expect(summary.textContent).toContain("No epidemic");
  expect(summary.textContent).not.toMatch(/NaN|undefined/);
  expect(records().textContent).not.toMatch(/NaN|undefined|Year -/);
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

test("a record names who has the most, and opens its first ten in place", () => {
  const year = world.society.history.years;
  const { settlementPopulation: people, settlementAlive: alive } = stateAt(
    world.society.history,
    year,
  );
  const largest = [...people.keys()]
    .filter((id) => alive[id] === 1)
    .sort((a, b) => people[b]! - people[a]!)
    .slice(0, 10)
    .map((id) => displayName(world, { kind: "settlement", id }, year));
  page(year);
  const record = within(records()).getByRole("button", { name: "Largest settlement" });
  const today = () => record.closest("tbody")!.querySelector("td")!;
  expect(today().textContent).toMatch(new RegExp(`^${largest[0]}`));
  expect(today().textContent).not.toContain(largest[1]);
  fireEvent.click(record);
  const names = within(today())
    .getAllByRole("listitem")
    .map((li) => li.querySelector(".record-figure")!.previousSibling!.textContent);
  expect(names).toEqual(largest);
});

test("the table sorts", () => {
  const years = world.society.history.years;
  page(years);
  const table = screen.getByRole("table", { name: "Realms ranked" });
  const rows = rankRows(world, stateAt(world.society.history, years));
  expect(rows.length).toBeGreaterThan(1);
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
