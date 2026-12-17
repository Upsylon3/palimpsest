// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { LineChart } from "../../src/ui/charts/LineChart.js";

afterEach(cleanup);

test("a click goes to the nearest point's year", () => {
  const onYear = vi.fn();
  const series = {
    label: "Provinces",
    unit: "provinces",
    points: [
      { year: 0, value: 1 },
      { year: 50, value: 3 },
      { year: 100, value: 2 },
    ],
  };
  render(<LineChart series={series} year={100} onYear={onYear} />);
  const chart = screen.getByRole("slider", { name: "Provinces over time" });
  // The chart spans 300 px on screen, Year 0 at its left edge and Year 100 at its right.
  chart.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 300, bottom: 90, width: 300, height: 90, x: 0, y: 0 }) as DOMRect;
  fireEvent.mouseMove(chart, { clientX: 170, clientY: 40 });
  expect(chart.getAttribute("aria-valuetext")).toBe("Year 50: 3 provinces");
  fireEvent.click(chart, { clientX: 170, clientY: 40 });
  expect(onYear).toHaveBeenCalledWith(50);
  fireEvent.click(chart, { clientX: 290, clientY: 40 });
  expect(onYear).toHaveBeenLastCalledWith(100);
});
