import type { ChosenSettings } from "@palimpsest/core";

/** What each setting is called in a link and in the id of a kept world, in the order they are written. */
const NAMES = {
  landFraction: "land",
  latitudeCenter: "latitude",
  latitudeSpan: "span",
  rain: "rain",
  foundingPeoples: "peoples",
  turbulence: "turbulence",
} as const satisfies Record<keyof ChosenSettings, string>;
const ENTRIES = Object.entries(NAMES) as [keyof ChosenSettings, string][];

const NUMBER = /^-?\d{1,3}(\.\d{1,20})?$/;

/** The chosen settings as names and values: [["land", "0.6"], ["peoples", "12"]]. */
export function writeChosen(chosen: ChosenSettings = {}): [string, string][] {
  return ENTRIES.flatMap(([key, name]) =>
    chosen[key] === undefined ? [] : [[name, String(chosen[key])]],
  );
}

/** Reads them back; null when one is no number. Which numbers will do is for the core to say. */
export function readChosen(from: URLSearchParams): ChosenSettings | null {
  const chosen: ChosenSettings = {};
  for (const [key, name] of ENTRIES) {
    const text = from.get(name);
    if (text === null) continue;
    if (!NUMBER.test(text)) return null;
    chosen[key] = Number(text);
  }
  return chosen;
}
