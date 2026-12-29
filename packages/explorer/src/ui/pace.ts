import type { WorldSettingsInput } from "@palimpsest/core";

/** Seconds that the parts of a usual world take on the machine of docs/PERFORMANCE.md. */
const USUAL = {
  tiny: { land: 0.05, history: 0.05 },
  standard: { land: 1, history: 2 },
  deep: { land: 4.1, history: 5.4 },
  // What history takes on a planet is that of the trial (docs/design/2026-12-29-palimpsest-planet.md).
  planet: { land: 67, history: 150 },
  "tiny-planet": { land: 0.1, history: 0.1 },
} as const;

/**
 * How long the parts of a world take, in seconds of the machine this was measured on
 * (docs/PERFORMANCE.md, "Settings"). What is left to the seed counts as usual. It is good to about
 * half as much again: enough to say how the parts compare, and one world with another.
 */
export function workOf(input: Omit<WorldSettingsInput, "seed">): {
  land: number;
  history: number;
  map: number;
} {
  const { size = "standard", historyYears = 1500, foundingPeoples = 5.5 } = input;
  const { landFraction = 0.32, latitudeCenter = 35, rain = 0.7, turbulence = 0.5 } = input;
  const usual = USUAL[size];
  const years = (historyYears / 1500) ** 1.65;
  const room = (landFraction / 0.36) ** 0.7;
  // A hot world holds more people, and so more towns, wars and roads.
  const warmth = 1.5 - Math.abs(latitudeCenter) / 90;
  const peoples = (foundingPeoples / 5.5) ** 0.5;
  // A dry one holds fewer, and a restless one has more wars.
  const rest = (0.87 + 0.18 * rain) * (0.9 + 0.2 * turbulence);
  const history = usual.history * years * room * warmth * peoples * rest;
  return { land: usual.land, history, map: 0.9 * usual.land * landFraction + 0.1 * history };
}

const total = (input: Omit<WorldSettingsInput, "seed">): number => {
  const { land, history, map } = workOf(input);
  return land + history + map;
};

/** How many times as long as a usual world one with these settings takes to make. */
export const slownessOf = (input: Omit<WorldSettingsInput, "seed">): number =>
  total(input) / total({});
