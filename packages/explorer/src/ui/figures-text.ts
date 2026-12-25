import { rankIn } from "../state/province-figures.js";
import { grouped, ordinal, plural } from "./text.js";

// How the figures of a province read, on the card at the pointer and on its page.

/** People per km²: "43.9". */
export const densityText = (d: number): string => (d < 0.05 ? "under 0.1" : d.toFixed(1));

/** What each person has beyond the food they eat: "87 days of food", "−12 days of food". */
export const perPersonText = (days: number): string =>
  `${days < 0 ? "−" : ""}${plural(Math.abs(days), "day", "days")} of food`;

/** What all of them have: "food for 27,043", "lacks food for 1,204". */
export const inAllText = (people: number): string =>
  `${people < 0 ? "lacks " : ""}food for ${grouped.format(Math.abs(people))}`;

/** The place of a province among all by one of its figures: "1st of 269". */
export function rankText(values: Float64Array, province: number): string {
  const { rank, of } = rankIn(values, province);
  return `${ordinal(rank)} of ${of}`;
}
