import { legsIn, roadCourse, routeKm, type EntityRef, type World } from "@palimpsest/core";
import { grouped } from "../../text.js";
import { joined, LIST_MAX, type Fact } from "./common.js";
import { goodLinks } from "./good.js";
import { link } from "./names.js";

/** What a great road carried, from where to where, the markets on it and the ways it led before. */
export function roadFacts(world: World, ref: EntityRef, year: number): Fact[] {
  const h = world.society.history;
  const road = h.roads[ref.id]!;
  const now = roadCourse(road, year);
  const { stops } = now;
  const legs = legsIn(h, stops, Math.max(year, now.year));
  const km = legs.reduce((sum, r) => sum + routeKm(world, r), 0);
  const town = (id: number) => link(world, "settlement", id, year);
  const before = road.courses.filter((c) => c.year < now.year).slice(-LIST_MAX);
  return [
    { label: "The way of", value: goodLinks(world, [road.good], year) },
    { label: "From", value: [town(stops[0]!), " to ", town(stops.at(-1)!)] },
    { label: "Length", value: [`${grouped.format(Math.round(km / 10) * 10)} km`] },
    ...(stops.length > 2
      ? [
          {
            label: "By way of",
            value: joined(
              stops.slice(1, -1).map((s) => [town(s)]),
              ", ",
            ),
          },
        ]
      : []),
    ...before.map((c) => ({
      label: `In Year ${c.year}`,
      value: joined(
        c.stops.map((s) => [town(s)]),
        ", ",
      ),
    })),
  ];
}
