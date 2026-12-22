// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { SHORTCUTS, Shortcuts } from "../src/ui/Shortcuts.js";

afterEach(cleanup);

test("? opens the list and Escape closes it", () => {
  render(
    <>
      <input aria-label="A field" />
      <button type="button">Elsewhere</button>
      <Shortcuts />
    </>,
  );
  // In a text field ? is a character, not a key binding.
  fireEvent.keyDown(screen.getByLabelText("A field"), { key: "?" });
  expect(screen.queryByRole("dialog")).toBeNull();
  const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
  elsewhere.focus();
  fireEvent.keyDown(elsewhere, { key: "?" });
  const dialog = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
  for (const s of SHORTCUTS) expect(dialog.textContent).toContain(s.does);
  expect(dialog.contains(document.activeElement)).toBe(true);
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  // The focus goes back to where it was.
  expect(document.activeElement).toBe(elsewhere);
});
