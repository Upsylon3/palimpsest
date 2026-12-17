import type { EntityRef, World } from "@palimpsest/core";
import { useMemo } from "react";
import { useReader } from "../reader.js";
import { LineChart } from "./LineChart.js";
import { seriesOf } from "./series.js";

/**
 * A page's charts over time ("Over time"), for the kinds that have them (`seriesOf`): a click on
 * one goes to that year through the reader, so Back returns, as after a year link.
 */
export function Charts({ world, entity, year }: { world: World; entity: EntityRef; year: number }) {
  const reader = useReader();
  const series = useMemo(() => seriesOf(world, entity), [world, entity]);
  const drawn = series.filter((s) => s.points.length >= 2);
  if (drawn.length === 0) return null;
  return (
    <section className="page-charts">
      <h3>Over time</h3>
      {drawn.map((s) => (
        <LineChart key={s.label} series={s} year={year} onYear={reader.goToYear} />
      ))}
    </section>
  );
}
