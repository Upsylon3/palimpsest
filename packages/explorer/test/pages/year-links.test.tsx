// @vitest-environment jsdom
import {
  findStories,
  generateWorld,
  stateAt,
  type EntityKind,
  type Stories,
  type World,
} from "@palimpsest/core";
import { cleanup, fireEvent } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { PagePanel } from "../../src/ui/PagePanel.js";
import { buildWorldIndex, type WorldIndex } from "../../src/worker/index-build.js";
import { renderWithReader } from "./reader-helper.js";

// A tiny world with a long history, so that every kind of page has something to show.
let world: World;
let index: WorldIndex;
let stories: Stories;
let present: number;

beforeAll(() => {
  world = generateWorld({ seed: "pages", size: "tiny", historyYears: 1500 });
  index = buildWorldIndex(world);
  stories = findStories(world);
  present = world.society.history.years;
});
afterEach(cleanup);

const KINDS: EntityKind[] = [
  "world",
  "realm",
  "province",
  "settlement",
  "people",
  "language",
  "war",
  "event",
  "landmass",
  "water",
  "lake",
  "river",
  "character",
  "dynasty",
  "religion",
  "landmark",
  "route",
  "epidemic",
  "innovation",
  "range",
  "volcano",
  "book",
];

function renderPage(kind: EntityKind, id: number, year: number, goToYear = vi.fn()) {
  const r = renderWithReader(
    <PagePanel
      world={world}
      index={index}
      stories={stories}
      onStory={() => {}}
      state={stateAt(world.society.history, year)}
      history={{ stack: [{ ref: { kind, id }, year: null }], at: 0 }}
      onBack={() => {}}
      onForward={() => {}}
      onClose={() => {}}
    />,
    { goToYear },
  );
  return { ...r, goToYear };
}

/** The text an element holds itself, not through its children. */
const ownText = (el: Element): string =>
  [...el.childNodes].map((n) => (n.nodeType === 3 ? n.textContent : "")).join("");

test("every year on every page is a link", () => {
  let pages = 0;
  for (const year of [present, 0]) {
    for (const kind of KINDS) {
      // The first and a later entity of the kind, when the world has them.
      for (const id of [0, 3]) {
        const { container } = renderPage(kind, id, year);
        if (container.textContent!.includes("Nothing is known of this.")) {
          cleanup();
          continue;
        }
        pages++;
        for (const el of container.querySelectorAll("*")) {
          const own = ownText(el);
          // A year inside a name stays in it: an event's title is its name ("The battle of X in
          // Year N"), as the text of a link to it is. A section's heading names the year the page
          // is read at ("The world in Year N"), where a link would go nowhere, and a chart's
          // readout names the point it shows, a click on the chart itself going to that year.
          if (!/\bYear \d+/.test(own) || el.closest(".page-title, h3, .line-chart") !== null) {
            continue;
          }
          const yearLink = el.closest("a.year-link");
          const page = el.closest("a.page-link");
          expect(
            yearLink !== null || (page !== null && page.textContent!.includes(own.trim())),
            `${kind} ${id} at ${year}: "${own}" in <${el.tagName.toLowerCase()} class="${el.className}">`,
          ).toBe(true);
        }
        cleanup();
      }
    }
  }
  expect(pages).toBeGreaterThan(30);
});

test("a click goes to that year", () => {
  const { container, goToYear, opened } = renderPage("realm", 0, present);
  const links = [...container.querySelectorAll<HTMLAnchorElement>("a.year-link")];
  expect(links.length).toBeGreaterThan(0);
  const link = links[0]!;
  fireEvent.click(link);
  expect(goToYear).toHaveBeenCalledTimes(1);
  expect(goToYear).toHaveBeenCalledWith(Number(/\d+/.exec(link.textContent!)![0]));
  expect(opened).toEqual([]);
});
