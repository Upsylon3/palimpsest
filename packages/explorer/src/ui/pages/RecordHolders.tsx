import {
  landRecords,
  recordsAt,
  type EntityRef,
  type LandKey,
  type RecordEntry,
  type RecordKey,
  type SentencePart,
  type World,
  type YearState,
  yearPart,
} from "@palimpsest/core";
import { useId, useMemo, useState } from "react";
import { Sentence } from "../Sentence.js";
import { compact, grouped, plural } from "../text.js";
import { titleOf, yearsText } from "./facts/index.js";

/** What a record is called and how its figure reads. */
interface Wording {
  label: string;
  figure: (n: number) => string;
  /** The figure is a stretch of years, which ended in the year it was reached or still lasts. */
  lasted?: true;
}

const count =
  (one: string, many: string) =>
  (n: number): string =>
    plural(n, one, many);
const people = count("person", "people");
const years = count("year", "years");
const provinces = count("province", "provinces");

const WORDINGS: Record<RecordKey, Wording> = {
  "town-people": { label: "Largest settlement", figure: people },
  "realm-land": { label: "Largest realm", figure: provinces },
  "realm-people": { label: "Most people ruled", figure: people },
  "realm-wealth": { label: "Richest realm", figure: (n) => `${compact.format(n)} in its treasury` },
  "realm-age": { label: "Longest-lived realm", figure: years, lasted: true },
  "realm-wars": { label: "Most wars fought", figure: count("war", "wars") },
  "realm-landmarks": { label: "Most landmarks built", figure: count("landmark", "landmarks") },
  reign: { label: "Longest reign", figure: years, lasted: true },
  conqueror: { label: "Greatest conqueror", figure: (n) => `${provinces(n)} taken` },
  children: { label: "Most children", figure: count("child", "children") },
  age: { label: "Longest life", figure: years, lasted: true },
  "house-rule": { label: "Longest-ruling house", figure: (n) => `${years(n)} on a throne` },
  "house-thrones": { label: "Most thrones at once", figure: count("throne", "thrones") },
  faith: { label: "Largest faith", figure: count("follower", "followers") },
  people: { label: "Largest people", figure: people },
  war: { label: "Largest war", figure: count("realm", "realms") },
  taken: { label: "Most often conquered", figure: count("time", "times") },
  plague: { label: "Deadliest epidemic", figure: count("death", "deaths") },
  route: { label: "Busiest trade route", figure: (n) => `${plural(n, "load", "loads")} a year` },
  road: {
    label: "Longest great road",
    figure: (n) => `${grouped.format(Math.round(n / 10) * 10)} km`,
  },
  market: { label: "Most goods in one market", figure: count("kind", "kinds") },
  landmark: { label: "Longest-standing landmark", figure: years, lasted: true },
  book: { label: "Most copied book", figure: count("copy", "copies") },
  treasure: { label: "Treasure with the most owners", figure: count("owner", "owners") },
  captivity: { label: "Longest in a foreign prison", figure: years, lasted: true },
  prize: { label: "Good most fought over", figure: count("war", "wars") },
};

const GROUPS: readonly { title: string; keys: readonly RecordKey[] }[] = [
  {
    title: "Settlements and realms",
    keys: [
      "town-people",
      "realm-land",
      "realm-people",
      "realm-wealth",
      "realm-age",
      "realm-wars",
      "realm-landmarks",
    ],
  },
  {
    title: "Rulers and houses",
    keys: ["reign", "conqueror", "captivity", "children", "age", "house-rule", "house-thrones"],
  },
  { title: "Faiths and peoples", keys: ["faith", "people"] },
  { title: "War and disease", keys: ["war", "taken", "prize", "plague"] },
  { title: "Trade", keys: ["route", "road", "market"] },
  { title: "Landmarks, books and treasures", keys: ["landmark", "book", "treasure"] },
];

const inUnits =
  (unit: string) =>
  (n: number): string =>
    `${grouped.format(n)} ${unit}`;

const LAND: Record<LandKey, Wording> = {
  landmass: { label: "Largest land", figure: inUnits("km²") },
  river: { label: "Longest river", figure: inUnits("km") },
  lake: { label: "Largest lake", figure: inUnits("km²") },
  range: { label: "Highest mountains", figure: inUnits("m") },
};

/** One place in a record: who has it, and what for. */
interface Place {
  ref: EntityRef;
  figure: SentencePart[];
}

/** When an all-time figure was reached; for a stretch of years, from when to when. */
function reached(
  entry: RecordEntry,
  lasted: boolean,
  lasts: boolean,
  year: number,
): SentencePart[] {
  // The first rulers come with children born before the history began.
  if (!lasted) return entry.year < 0 ? ["before Year 0"] : [yearPart(entry.year)];
  const from = entry.year - entry.value;
  // Those who were there when the history began have no first year to go to.
  if (from < 0)
    return lasts ? ["since before the history began"] : ["until ", yearPart(entry.year)];
  return yearsText(from, lasts ? -1 : entry.year, year);
}

interface RowProps {
  world: World;
  year: number;
  label: string;
  /** The places at the end of the year shown and those of all time, or the one list there is. */
  cells: readonly (readonly Place[])[];
}

/** A record: its first place, or its first ten once its name is pressed. */
function RecordRow({ world, year, label, cells }: RowProps) {
  const [open, setOpen] = useState(false);
  const holder = ({ ref, figure }: Place) => (
    <>
      <Sentence parts={[{ ref, text: titleOf(world, ref, year) }]} />
      <span className="record-figure">
        <Sentence parts={figure} />
      </span>
    </>
  );
  return (
    <tbody>
      <tr>
        <th scope="rowgroup" colSpan={2}>
          {cells.some((places) => places.length > 1) ? (
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
              {label}
            </button>
          ) : (
            label
          )}
        </th>
      </tr>
      <tr>
        {cells.map((places, at) => (
          <td key={at} colSpan={cells.length === 1 ? 2 : 1}>
            {places.length === 0 && "None"}
            {places.length > 0 && !open && holder(places[0]!)}
            {places.length > 0 && open && (
              <ol>
                {places.map((place) => (
                  <li key={place.ref.id}>{holder(place)}</li>
                ))}
              </ol>
            )}
          </td>
        ))}
      </tr>
    </tbody>
  );
}

/** The record holders in the year shown and of all time up to it, and those of the land. */
export function RecordHolders({ world, state }: { world: World; state: YearState }) {
  const { year } = state;
  const title = useId();
  const records = useMemo(() => recordsAt(world, state), [world, state]);
  const land = useMemo(() => landRecords(world), [world]);
  const held = new Map(records.filter((r) => r.ever.length > 0).map((r) => [r.key, r]));

  const cellsOf = (key: RecordKey): Place[][] => {
    const { now, ever } = held.get(key)!;
    const { figure, lasted = false } = WORDINGS[key];
    const lasting = new Set(now?.map(({ ref }) => ref.id));
    const best = ever.map((entry) => {
      const lasts = entry.year === year && lasting.has(entry.ref.id);
      return {
        ref: entry.ref,
        figure: [`${figure(entry.value)} · `, ...reached(entry, lasted, lasts, year)],
      };
    });
    if (now === null) return [best];
    return [now.map(({ ref, value }) => ({ ref, figure: [figure(value)] })), best];
  };

  return (
    <section className="page-records" aria-labelledby={title}>
      <h3 id={title}>Record holders in Year {year}</h3>
      <p className="page-hint">
        {held.size === 0
          ? "Nobody holds a record yet."
          : `Press a record for its first ten.${
              year < world.society.history.years ? " All time runs up to the year shown." : ""
            }`}
      </p>
      {GROUPS.filter(({ keys }) => keys.some((key) => held.has(key))).map((group) => (
        <table key={group.title} className="record-table">
          <caption>{group.title}</caption>
          <thead>
            <tr>
              <th scope="col">At the time</th>
              <th scope="col">All time</th>
            </tr>
          </thead>
          {group.keys
            .filter((key) => held.has(key))
            .map((key) => (
              <RecordRow
                key={key}
                world={world}
                year={year}
                label={WORDINGS[key].label}
                cells={cellsOf(key)}
              />
            ))}
        </table>
      ))}
      <table className="record-table">
        <caption>The land</caption>
        {land
          .filter(({ holders }) => holders.length > 0)
          .map(({ key, holders }) => (
            <RecordRow
              key={key}
              world={world}
              year={year}
              label={LAND[key].label}
              cells={[
                holders.map(({ ref, value }) => ({ ref, figure: [LAND[key].figure(value)] })),
              ]}
            />
          ))}
      </table>
    </section>
  );
}
