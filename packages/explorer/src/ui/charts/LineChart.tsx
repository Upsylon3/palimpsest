import { useState, type KeyboardEvent, type MouseEvent } from "react";
import type { Series } from "./series.js";

/** The chart's drawing box (it scales to its column) and its inner margins. */
const W = 300;
const H = 72;
const PAD_X = 6;
const PAD_Y = 6;

const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** "Year 850: 41 provinces". */
function pointText(series: Series, p: { year: number; value: number }): string {
  const unit =
    p.value === 1 && series.unit !== "people" ? series.unit.replace(/s$/, "") : series.unit;
  return `Year ${p.year}: ${grouped.format(p.value)} ${unit}`;
}

/**
 * A small ink line chart of `series` over its years, with a dotted mark at the viewed `year`.
 * The readout under its label says the point nearest the pointer, or the keyboard's point, or
 * else the one nearest the viewed year. A click goes to the nearest point's year (`onYear`); from
 * the keyboard it is a slider: the arrow keys (and Home, End) move between points and Enter goes.
 * With fewer than two points there is nothing to draw.
 */
export function LineChart({
  series,
  year,
  onYear,
}: {
  series: Series;
  year: number;
  onYear: (year: number) => void;
}) {
  const [at, setAt] = useState<number | null>(null);
  const pts = series.points;
  if (pts.length < 2) return null;
  const first = pts[0]!.year;
  const last = pts[pts.length - 1]!.year;
  const max = Math.max(...pts.map((p) => p.value)) || 1;
  const xOf = (y: number): number => PAD_X + ((y - first) / (last - first || 1)) * (W - 2 * PAD_X);
  const yOf = (v: number): number => H - PAD_Y - (v / max) * (H - 2 * PAD_Y);
  const nearest = (x: number): number => {
    let best = 0;
    pts.forEach((p, i) => {
      if (Math.abs(xOf(p.year) - x) < Math.abs(xOf(pts[best]!.year) - x)) best = i;
    });
    return best;
  };
  const pointerX = (e: MouseEvent<SVGSVGElement>): number => {
    const box = e.currentTarget.getBoundingClientRect();
    return box.width > 0 ? ((e.clientX - box.left) / box.width) * W : 0;
  };
  const shown = at ?? nearest(xOf(Math.min(last, Math.max(first, year))));
  const point = pts[shown]!;
  const path = pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.year).toFixed(1)},${yOf(p.value).toFixed(1)}`)
    .join("");
  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>): void => {
    const to =
      e.key === "ArrowLeft" || e.key === "ArrowDown"
        ? shown - 1
        : e.key === "ArrowRight" || e.key === "ArrowUp"
          ? shown + 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? pts.length - 1
              : null;
    if (to !== null) {
      e.preventDefault();
      setAt(Math.min(pts.length - 1, Math.max(0, to)));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onYear(point.year);
    }
  };
  return (
    <figure className="line-chart">
      <figcaption>
        <span className="chart-label">{series.label}</span>{" "}
        <span className="chart-readout">{pointText(series, point)}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="slider"
        tabIndex={0}
        aria-label={`${series.label} over time`}
        aria-valuemin={first}
        aria-valuemax={last}
        aria-valuenow={point.year}
        aria-valuetext={pointText(series, point)}
        onMouseMove={(e) => setAt(nearest(pointerX(e)))}
        onMouseLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onClick={(e) => onYear(pts[nearest(pointerX(e))]!.year)}
        onKeyDown={onKeyDown}
      >
        <line className="chart-base" x1={PAD_X} x2={W - PAD_X} y1={H - PAD_Y} y2={H - PAD_Y} />
        {year >= first && year <= last && (
          <line className="chart-now" x1={xOf(year)} x2={xOf(year)} y1={0} y2={H} />
        )}
        <path className="chart-line" d={path} />
        <circle className="chart-dot" cx={xOf(point.year)} cy={yOf(point.value)} r={2.5} />
      </svg>
    </figure>
  );
}
