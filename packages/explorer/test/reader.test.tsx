// @vitest-environment jsdom
import type { EntityRef } from "@palimpsest/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { nextHighlight, ReaderContext, type Reader } from "../src/ui/reader.js";
import { Sentence } from "../src/ui/Sentence.js";

afterEach(cleanup);

const A: EntityRef = { kind: "realm", id: 3 };
const B: EntityRef = { kind: "settlement", id: 7 };

test("nextHighlight keeps the last hover", () => {
  let lit = nextHighlight(null, { type: "hover", ref: A });
  lit = nextHighlight(lit, { type: "hover", ref: B });
  // The pointer left A after it entered B: B stays lit.
  lit = nextHighlight(lit, { type: "unhover", ref: A });
  expect(lit).toEqual(B);
  expect(nextHighlight(lit, { type: "unhover", ref: B })).toBeNull();
});

test("a link reports hover, leave, focus and blur", () => {
  const reader: Reader = {
    open: vi.fn(),
    hover: vi.fn(),
    unhover: vi.fn(),
    goToYear: vi.fn(),
    show: vi.fn(),
    chip: () => null,
  };
  render(
    <ReaderContext.Provider value={reader}>
      <Sentence parts={["The realm of ", { ref: A, text: "Bomemä" }]} />
    </ReaderContext.Provider>,
  );
  const link = screen.getByRole("link", { name: "Bomemä" });
  fireEvent.pointerEnter(link);
  expect(reader.hover).toHaveBeenLastCalledWith(A, link);
  fireEvent.pointerLeave(link);
  expect(reader.unhover).toHaveBeenLastCalledWith(A);
  fireEvent.focus(link);
  fireEvent.blur(link);
  expect(reader.hover).toHaveBeenCalledTimes(2);
  expect(reader.unhover).toHaveBeenCalledTimes(2);
  fireEvent.click(link);
  expect(reader.open).toHaveBeenCalledWith(A);
  expect(reader.hover).toHaveBeenCalledTimes(2);
});
