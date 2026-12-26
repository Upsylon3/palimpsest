import type { ChosenSettings } from "@palimpsest/core";
import { useState } from "react";
import { slownessOf } from "./pace.js";
import {
  climateText,
  landText,
  peoplesText,
  rainText,
  spanText,
  turbulenceText,
} from "./settings-text.js";

/** What the reader asks of the next world. */
export interface Wishes {
  size: "standard" | "deep";
  /** Empty for one chosen at random. */
  seed: string;
  /** Null for the usual length. */
  years: number | null;
  /** The settings that are not left to the seed. */
  chosen: ChosenSettings;
}

export const NO_WISHES: Wishes = { size: "standard", seed: "", years: null, chosen: {} };

/** How many settings are not as they are at first. */
const countOf = ({ size, seed, years, chosen }: Wishes): number =>
  Number(size !== "standard") +
  Number(seed.trim() !== "") +
  Number(years !== null) +
  Object.keys(chosen).length;

/** A setting that is left to the seed until its slider is moved. */
interface Slider {
  key: keyof ChosenSettings;
  label: string;
  min: number;
  max: number;
  step: number;
  /** Where it rests while the seed decides. */
  rests: number;
  /** How many of its steps make one of the setting's. */
  per: number;
  text: (value: number) => string;
}

/**
 * The generator takes more than is offered here: beyond 60° from the equator, and in histories
 * shorter than 300 years, a world can be all but empty. The widest climates end at the poles.
 */
const SLIDERS: readonly Slider[] = [
  {
    key: "landFraction",
    label: "Land",
    min: 10,
    max: 70,
    step: 5,
    rests: 30,
    per: 100,
    text: landText,
  },
  {
    key: "latitudeCenter",
    label: "Climate",
    min: -60,
    max: 60,
    step: 5,
    rests: 35,
    per: 1,
    text: climateText,
  },
  {
    key: "latitudeSpan",
    label: "Range of climates",
    min: 5,
    max: 60,
    step: 5,
    rests: 30,
    per: 1,
    text: spanText,
  },
  {
    key: "rain",
    label: "Rain",
    min: 2,
    max: 12,
    step: 1,
    rests: 7,
    per: 10,
    text: rainText,
  },
  {
    key: "foundingPeoples",
    label: "Founding peoples",
    min: 1,
    max: 16,
    step: 1,
    rests: 6,
    per: 1,
    text: peoplesText,
  },
  {
    key: "turbulence",
    label: "Turbulence",
    min: 0,
    max: 10,
    step: 1,
    rests: 5,
    per: 10,
    text: turbulenceText,
  },
];
const YEARS = { min: 300, max: 3000, step: 100 };

interface Props {
  wishes: Wishes;
  onWishes: (wishes: Wishes) => void;
  /** How long a history is when nothing is asked for. */
  usualYears: number;
  /** The id of the text that says what is wrong with the seed, if something is. */
  seedError: string | undefined;
}

function Undo({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="reset" aria-label={label} title={label} onClick={onClick}>
      Undo
    </button>
  );
}

/** The settings of the next world: closed until they are wanted, and none has to be touched. */
export function SettingsDrawer({ wishes, onWishes, usualYears, seedError }: Props) {
  const { size, seed, years, chosen } = wishes;
  const [isOpen, setOpen] = useState(() => countOf(wishes) > 0);
  const change = (part: Partial<Wishes>): void => onWishes({ ...wishes, ...part });
  const choose = (key: keyof ChosenSettings, value: number | undefined): void => {
    const next = { ...chosen };
    if (value === undefined) delete next[key];
    else next[key] = value;
    change({ chosen: next });
  };
  const count = countOf(wishes);
  const slowness = slownessOf({ size, historyYears: years ?? usualYears, ...chosen });
  return (
    <details className="drawer" open={isOpen} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Settings{count > 0 && ` (${count} changed)`}</summary>
      <div className="options">
        <label>
          <span>Size</span>
          <select value={size} onChange={(e) => change({ size: e.target.value as Wishes["size"] })}>
            <option value="standard">Standard</option>
            <option value="deep">Deep (slower, richer)</option>
          </select>
        </label>
        <label>
          <span>Seed</span>
          <input
            type="text"
            value={seed}
            placeholder="Chosen at random"
            spellCheck={false}
            autoComplete="off"
            aria-invalid={seedError !== undefined}
            aria-describedby={seedError}
            onChange={(e) => change({ seed: e.target.value })}
          />
        </label>
        <div className="setting">
          <label>
            <span>
              History length:{" "}
              <span className="said">{(years ?? usualYears).toLocaleString("en-US")} years</span>
            </span>
            <input
              type="range"
              aria-label="History length in years"
              {...YEARS}
              value={years ?? usualYears}
              onChange={(e) => change({ years: Number(e.target.value) })}
            />
          </label>
          {years !== null && (
            <Undo label="History length: as usual" onClick={() => change({ years: null })} />
          )}
        </div>
        {SLIDERS.map(({ key, label, min, max, step, rests, per, text }) => {
          const value = chosen[key];
          const said = value === undefined ? "up to the seed" : text(value);
          return (
            <div key={key} className={`setting${value === undefined ? " is-seeds" : ""}`}>
              <label>
                <span>
                  {label}: <span className="said">{said}</span>
                </span>
                <input
                  type="range"
                  aria-label={label}
                  aria-valuetext={said}
                  {...{ min, max, step }}
                  value={value === undefined ? rests : Math.round(value * per)}
                  onChange={(e) => choose(key, Number(e.target.value) / per)}
                />
              </label>
              {value !== undefined && (
                <Undo
                  label={`${label}: leave it to the seed`}
                  onClick={() => choose(key, undefined)}
                />
              )}
            </div>
          );
        })}
      </div>
      <p className="drawer-note" role="status">
        {slowness >= 1.75 &&
          `A world like this takes about ${Math.round(slowness)} times as long to make as usual.`}
      </p>
    </details>
  );
}
