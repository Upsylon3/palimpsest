// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, test, vi } from "vitest";
import { parseYear, Timeline } from "../src/ui/Timeline.js";

afterEach(cleanup);

it.each([
  ["812", 812],
  [" 0812 ", 812],
  ["99999", 1500],
  ["-5", 0],
  ["", null],
  ["abc", null],
  ["12.5", null],
  ["1e3", null],
])("parseYear(%j) with 1500 years is %j", (text, want) => {
  expect(parseYear(text, 1500)).toBe(want);
});

test("Enter goes, Escape does not", () => {
  const onYearTyped = vi.fn();
  render(<Timeline years={1500} year={1500} onYear={() => {}} onYearTyped={onYearTyped} />);
  fireEvent.click(screen.getByRole("button", { name: /^Year 1500/ }));
  const field = screen.getByRole("textbox", { name: "Go to year" });
  fireEvent.change(field, { target: { value: "812" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(onYearTyped).toHaveBeenCalledExactlyOnceWith(812);
  expect(screen.queryByRole("textbox", { name: "Go to year" })).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /^Year 1500/ }));
  const again = screen.getByRole("textbox", { name: "Go to year" });
  fireEvent.change(again, { target: { value: "300" } });
  fireEvent.keyDown(again, { key: "Escape" });
  expect(onYearTyped).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("textbox", { name: "Go to year" })).toBeNull();
  expect(screen.getByRole("button", { name: /^Year 1500/ })).toBeTruthy();
});
