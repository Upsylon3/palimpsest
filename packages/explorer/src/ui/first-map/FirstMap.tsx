import { useEffect, useState } from "react";
import { lessMotion } from "../../map/motion.js";
import { RadioRow } from "../RadioRow.js";
import { FIRST_MAP, pictureFile, type Cut } from "./first-map.js";

const FILES = import.meta.glob<string>("./*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});
const { name, years } = FIRST_MAP;
const LAST = years.length - 1;
const OPTIONS = years.map((year) => ({ value: String(year), label: String(year) }));
/** How long a year stays before the next one comes, ms. */
const STAY = 3200;

/**
 * The map behind the title: one land at several years of its history. They go by once, the next
 * fetched while one shows, and stop at the last or where the reader chooses one. Where less motion
 * is asked for, only the last shows. `onOpen` makes the world itself.
 */
export function FirstMap({ onOpen }: { onOpen: () => void }) {
  const [at, setAt] = useState(() => (lessMotion() ? LAST : 0));
  const [isPlaying, setPlaying] = useState(() => !lessMotion());
  const [loaded, setLoaded] = useState<readonly number[]>([]);
  /** The last of the chosen years whose picture is there: it stays until the next one is. */
  const [shown, setShown] = useState(-1);
  if (shown !== at && loaded.includes(at)) setShown(at);
  const isNextThere = loaded.includes(at) && loaded.includes(at + 1);
  useEffect(() => {
    if (!isPlaying || !isNextThere) return;
    const timer = window.setTimeout(() => setAt(at + 1), STAY);
    return () => window.clearTimeout(timer);
  }, [isPlaying, isNextThere, at]);

  const url = (cut: Cut, i: number): string => FILES[`./${pictureFile(cut, years[i]!)}`]!;
  const isWanted = (i: number): boolean =>
    i === at || loaded.includes(i) || (isPlaying && i === at + 1 && loaded.includes(at));
  return (
    <>
      <div className="first-map" role="img" aria-label="The map of a world, its realms in colour">
        {/* Each lies on the year before it, so that nothing pales while one fades in. */}
        {years.map(
          (year, i) =>
            isWanted(i) && (
              <picture key={year}>
                <source media="(max-width: 639.98px)" srcSet={url("narrow", i)} />
                <img
                  src={url("wide", i)}
                  alt=""
                  className={i <= shown && loaded.includes(i) ? "is-shown" : ""}
                  onLoad={() => setLoaded((was) => (was.includes(i) ? was : [...was, i]))}
                />
              </picture>
            ),
        )}
      </div>
      <div className="first-map-years">
        <span>{name} in the year</span>
        <div className="first-map-choice">
          <RadioRow
            label={`Year of the map of ${name}`}
            className="year-choice"
            options={OPTIONS}
            value={String(years[at])}
            onChange={(year) => {
              setPlaying(false);
              setAt(years.findIndex((y) => String(y) === year));
            }}
          />
          <button type="button" onClick={onOpen}>
            Open {name}
          </button>
        </div>
      </div>
    </>
  );
}
