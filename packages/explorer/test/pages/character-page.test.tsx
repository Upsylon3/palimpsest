// @vitest-environment jsdom
import { findStories, generateWorld, stateAt, type World } from "@palimpsest/core";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, expect, test } from "vitest";
import { FamilyTree } from "../../src/ui/FamilyTree.js";
import { childrenOf } from "../../src/ui/family.js";
import { CharacterPage } from "../../src/ui/pages/CharacterPage.js";
import { buildWorldIndex, type WorldIndex } from "../../src/worker/index-build.js";
import { renderWithReader } from "./reader-helper.js";

let world: World;
let index: WorldIndex;

beforeAll(() => {
  world = generateWorld({ seed: "pages", size: "tiny" });
  index = buildWorldIndex(world);
});

afterEach(cleanup);

test("character page says not yet born before birth", () => {
  const h = world.society.history;
  const c = h.characters.find((x) => x.born > 0 && x.father >= 0)!;
  expect(c, "a character born during the history, of a known father").toBeDefined();
  const at = (year: number) => ({
    world,
    index,
    stories: findStories(world),
    onStory: () => {},
    state: stateAt(h, year),
    entity: { kind: "character", id: c.id } as const,
  });
  const { rerender } = render(<CharacterPage {...at(c.born - 1)} />);
  // The year is a link of its own, so the status is matched on the element that holds it all.
  const status = `Not yet born — born in Year ${c.born}`;
  expect(
    screen.getByText(
      (_, el) =>
        el !== null &&
        el.textContent === status &&
        [...el.children].every((child) => child.textContent !== status),
    ),
  ).toBeTruthy();
  // Before the birth no family is drawn and no fact is given.
  expect(screen.queryByRole("tree")).toBeNull();
  expect(screen.queryByText("Father")).toBeNull();

  rerender(<CharacterPage {...at(c.born)} />);
  expect(screen.queryByText(/Not yet born/)).toBeNull();
  expect(screen.getByText("Born")).toBeTruthy();
  expect(screen.getByText("Father")).toBeTruthy();
  expect(screen.getByRole("tree")).toBeTruthy();
});

test("family tree is navigable with arrows", () => {
  const h = world.society.history;
  // A focus with a known parent and a grandchild: three generations open at first.
  const c = h.characters.find(
    (x) => x.father >= 0 && childrenOf(h, x.id).some((k) => childrenOf(h, k).length > 0),
  )!;
  expect(c, "a character with a father and a grandchild").toBeDefined();
  const { opened } = renderWithReader(
    <FamilyTree world={world} focus={c.id} year={h.years} label="Family" />,
  );
  const tree = screen.getByRole("tree", { name: "Family" });
  const items = () => within(tree).getAllByRole("treeitem");
  const stops = () => items().filter((li) => li.tabIndex === 0);
  const focus = items().find((li) => li.getAttribute("aria-current") === "true")!;
  // One tab stop, on the focus.
  expect(stops()).toEqual([focus]);
  expect(focus.getAttribute("aria-expanded")).toBe("true");
  focus.focus();

  const at = items().indexOf(focus);
  fireEvent.keyDown(focus, { key: "ArrowDown" });
  expect(document.activeElement).toBe(items()[at + 1]);
  expect(stops()).toEqual([items()[at + 1]]);
  fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
  expect(document.activeElement).toBe(focus);

  // Left closes the focus, then goes to its parent; Right opens and goes to the first child.
  const shown = items().length;
  fireEvent.keyDown(focus, { key: "ArrowLeft" });
  expect(focus.getAttribute("aria-expanded")).toBe("false");
  expect(items().length).toBeLessThan(shown);
  expect(document.activeElement).toBe(focus);
  fireEvent.keyDown(focus, { key: "ArrowLeft" });
  const parent = focus.parentElement!.closest('[role="treeitem"]');
  expect(document.activeElement).toBe(parent);
  fireEvent.keyDown(parent!, { key: "ArrowRight" });
  expect(document.activeElement).toBe(within(parent as HTMLElement).getAllByRole("treeitem")[0]);

  fireEvent.keyDown(document.activeElement!, { key: "End" });
  expect(document.activeElement).toBe(items().at(-1));
  fireEvent.keyDown(document.activeElement!, { key: "Home" });
  expect(document.activeElement).toBe(items()[0]);
  fireEvent.keyDown(document.activeElement!, { key: "Enter" });
  expect(opened).toHaveLength(1);
  expect(opened[0]!.kind).toBe("character");
});
