import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8").replace(
  /\/\*.*?\*\//gs,
  "",
);
/** The rules below the list of names at the top (`:root`). */
const rules = css.slice(css.indexOf("}") + 1);

it("every rule takes its colours and its sizes of text from the names at the top", () => {
  const colours = rules.match(/#[0-9a-f]{3,8}\b|\b(rgb|hsl)a?\([^)]*\)/gi) ?? [];
  // Black is no ink here: the mask of a list that goes on under its edge.
  expect(colours.filter((colour) => colour !== "#000")).toEqual([]);
  const sizes = [...rules.matchAll(/font(?:-size)?: ([^;]+);/g)].map(([, size]) => size!);
  const named = /^(var\(--text(-name|-title|-head|-note)?\)|inherit)/;
  // The letter on the compass is part of a drawing.
  expect(sizes.filter((size) => !named.test(size) && size !== "11px")).toEqual([]);
});

it("only names are in italics", () => {
  const italic = [...rules.matchAll(/([^{}]+)\{[^{}]*font-style: italic/g)].map(([, s]) =>
    s!.trim(),
  );
  expect(italic).toEqual([
    "h1",
    ".plan-names .plan-name",
    ".hover-title",
    ".page-title",
    ".book-title",
    ".tour-title",
  ]);
});
