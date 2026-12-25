import type { ChosenSettings } from "@palimpsest/core";

// The settings of a world in words, for the drawer, the list of worlds and the map.

/** "45° north", "on the equator". */
const latitudeText = (degrees: number): string =>
  degrees === 0 ? "on the equator" : `${Math.abs(degrees)}° ${degrees > 0 ? "north" : "south"}`;

/** The first of the words whose limit a value does not pass. */
const wordFor = (value: number, words: readonly (readonly [number, string])[]): string =>
  (words.find(([limit]) => value <= limit) ?? words[words.length - 1]!)[1];

/** Of the middle of the map. */
export const climateText = (degrees: number): string => {
  const word = wordFor(Math.abs(degrees), [
    [15, "tropical"],
    [25, "hot"],
    [35, "warm"],
    [50, "temperate"],
    [90, "cold"],
  ]);
  return `${word}, ${latitudeText(degrees)}`;
};

export const spanText = (degrees: number): string => {
  const word = wordFor(degrees, [
    [10, "hardly any"],
    [20, "small"],
    [35, "usual"],
    [50, "wide"],
    [90, "very wide"],
  ]);
  return `${word}, ${degrees}° from north to south`;
};

/** Of the share of the rain that the winds could bring: Earth's land gets about 0.4 of it. */
export const rainText = (share: number): string =>
  wordFor(share, [
    [0.35, "very dry"],
    [0.55, "dry"],
    [0.8, "average"],
    [1, "wet"],
    [1.2, "very wet"],
  ]);

/** How much of the map the known world takes, inside the ocean round it (the core's `knownWorldArea`). */
const KNOWN_WORLD = 0.6;

/** The setting is a share of the known world, but what the reader sees is the map. */
export const landText = (share: number): string =>
  `${Math.round(share * KNOWN_WORLD * 100)}% of the map`;

export const peoplesText = (count: number): string =>
  count === 1 ? "as few as can be" : `about ${count}`;

export const turbulenceText = (value: number): string =>
  wordFor(value, [
    [0.1, "very calm"],
    [0.3, "calm"],
    [0.6, "average"],
    [0.8, "restless"],
    [1, "very restless"],
  ]);

/** What a world was asked for beyond its seed, size and years, in a few words each. */
export function chosenText(chosen: ChosenSettings = {}): string[] {
  const { landFraction, latitudeCenter, latitudeSpan, rain, foundingPeoples, turbulence } = chosen;
  const said: string[] = [];
  if (landFraction !== undefined) said.push(`land on ${landText(landFraction)}`);
  if (latitudeCenter !== undefined) said.push(latitudeText(latitudeCenter));
  if (latitudeSpan !== undefined) said.push(`${latitudeSpan}° from north to south`);
  if (rain !== undefined) said.push(rainText(rain) === "average" ? "average rain" : rainText(rain));
  if (foundingPeoples !== undefined)
    said.push(`${foundingPeoples} founding ${foundingPeoples === 1 ? "people" : "peoples"}`);
  if (turbulence !== undefined) said.push(turbulenceText(turbulence));
  return said;
}
