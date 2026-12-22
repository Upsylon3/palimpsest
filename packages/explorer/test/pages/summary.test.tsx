// @vitest-environment jsdom
import { generateWorld, stateAt, type World } from "@palimpsest/core";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, test } from "vitest";
import { rankRows } from "../../src/ui/pages/summary.js";
import { WorldPage } from "../../src/ui/pages/WorldPage.js";
import { buildWorldIndex, type WorldIndex } from "../../src/worker/index-build.js";

let world: World;
let index: WorldIndex;

beforeAll(() => {
  world = generateWorld({ seed: "pages", size: "tiny", historyYears: 1500 });
  index = buildWorldIndex(world);
});

afterEach(cleanup);

const page = (year: number) =>
  render(
    <WorldPage
      world={world}
      index={index}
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
