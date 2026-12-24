import { clamp } from "./geometry";
import type { Plan } from "./plan";

/** Metres as whole quarters of one, those beyond `most` cut to it. */
export const quarters = (metres: Float32Array, most: number): Int16Array =>
  Int16Array.from(metres, (m) => Math.round(clamp(m, -most, most) * 4));

/** Lengths to 10 cm, shares and directions to a thousandth. (`+ 0` turns -0 into 0.) */
const short = (v: number): number =>
  (Math.abs(v) <= 1 ? Math.round(v * 1000) / 1000 : Math.round(v * 10) / 10) + 0;

function shorten(value: unknown): unknown {
  if (typeof value === "number") return short(value);
  if (typeof value !== "object" || value === null || ArrayBuffer.isView(value)) return value;
  const holder = value as Record<string, unknown>;
  for (const key of Object.keys(holder)) holder[key] = shorten(holder[key]);
  return holder;
}

/** To parts of a power of two, whose last digits are zeros in the array as well. */
function cut(array: Float32Array, parts: number): void {
  for (let i = 0; i < array.length; i++) array[i] = Math.round(array[i]! * parts) / parts + 0;
}

/**
 * The plan with its numbers cut to what can be seen, in place. Packed, it then takes a third of the
 * room. It is the last step of making one, so that a kept plan and a new one are the same.
 */
export function rounded(plan: Plan): Plan {
  shorten(plan);
  cut(plan.lots, 512);
  cut(plan.trees, 8);
  cut(plan.people, 8);
  return plan;
}
