// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, test, vi } from "vitest";
import { parseYear, Timeline } from "../src/ui/Timeline.js";
import { figuresOf, groupMarks } from "../src/ui/timeline-scale.js";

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

test("marks that would touch are one, the nearest first", () => {
  // On 616 px a year of 1,500 is 0.4 px wide.
  const group = (...years: number[]) =>
    groupMarks(
      years.map((year, event) => ({ year, event })),
      1500,
      616,
      26,
    );
  const yearsOf = (groups: ReturnType<typeof group>) =>
    groups.map((g) => g.marks.map((m) => m.year));
  expect(yearsOf(group())).toEqual([]);
  const groups = group(10, 10, 12, 300, 320, 1500);
  expect(yearsOf(groups)).toEqual([[10, 10, 12], [300, 320], [1500]]);
  expect(groups[1]!.x).toBeCloseTo(8 + 0.4 * 310);
  // 90 is nearer to 50 than 50 to 0, and what the two make together is clear of 0.
  expect(yearsOf(group(0, 50, 90))).toEqual([[0], [50, 90]]);
});

test("the scale has a figure for every century, or for every fifth or tenth", () => {
  expect(figuresOf(400, 616)).toEqual([0, 100, 200, 300, 400]);
  expect(figuresOf(1500, 616)).toEqual([0, 500, 1000, 1500]);
  expect(figuresOf(3000, 280)).toEqual([0, 1000, 2000, 3000]);
});

test("a mark goes to its year, and one that stands for several lists them", () => {
  const onMark = vi.fn();
  const marks = [200, 210, 900].map((year, event) => ({ year, event }));
  const tellEvent = (id: number) => `Event ${id}.`;
  render(<Timeline {...{ years: 1500, year: 210, marks, tellEvent, onMark }} onYear={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Year 900: Event 2." }));
  expect(onMark).toHaveBeenLastCalledWith(900);

  const mark = screen.getByRole("button", { name: "2 events, years 200 to 210" });
  fireEvent.click(mark);
  const list = within(screen.getByRole("list"));
  const [first, second] = list.getAllByRole("button");
  // The row of the year shown has the focus.
  expect(document.activeElement).toBe(second);
  fireEvent.keyDown(second!, { key: "ArrowUp" });
  expect(document.activeElement).toBe(first);
  expect(first!.textContent).toBe("200 Event 0.");
  fireEvent.click(first!);
  expect(onMark).toHaveBeenLastCalledWith(200);
  fireEvent.keyDown(first!, { key: "Escape" });
  expect(screen.queryByRole("list")).toBeNull();
  expect(document.activeElement).toBe(mark);
});
