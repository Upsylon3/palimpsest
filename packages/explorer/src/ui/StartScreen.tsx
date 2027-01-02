import { SettingsError, resolveSettings, type WorldSettingsInput } from "@palimpsest/core";
import { useRef, useState, type FormEvent } from "react";
import { newSeed } from "../worker/transfer.js";
import type { KeptWorld } from "../saves/kept-world.js";
import { SettingsDrawer, type Wishes } from "./SettingsDrawer.js";
import { FirstMap } from "./first-map/FirstMap.js";
import { FIRST_MAP } from "./first-map/first-map.js";
import { WorldList } from "./WorldList.js";

/** Sizes that the settings do not offer, to be had with `?size=` in the address. */
const HIDDEN = ["tiny", "tiny-planet", "planet"] as const;

function sizeOverride(): (typeof HIDDEN)[number] | null {
  const asked = new URLSearchParams(window.location.search).get("size");
  return HIDDEN.find((size) => size === asked) ?? null;
}

interface Props {
  /** What the settings stand at; they are kept while other screens show. */
  wishes: Wishes;
  onWishes: (wishes: Wishes) => void;
  onStart: (input: WorldSettingsInput) => void;
  onOpen: (world: KeptWorld) => void;
  onFile: (file: File) => void;
}

export function StartScreen({ wishes, onWishes, onStart, onOpen, onFile }: Props) {
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const size = sizeOverride() ?? wishes.size;

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const { seed, years, chosen } = wishes;
    const input: WorldSettingsInput = {
      seed: seed.trim() === "" ? newSeed() : seed,
      size,
      ...(years === null ? {} : { historyYears: years }),
      ...chosen,
    };
    try {
      resolveSettings(input);
    } catch (e) {
      if (e instanceof SettingsError) {
        setError(e.message);
        return;
      }
      throw e;
    }
    setError(null);
    onStart(input);
  };

  return (
    <main className="start">
      <div className="cartouche">
        <h1>Palimpsest</h1>
        <p className="lede">A world with a history, drawn as an atlas.</p>
        <form onSubmit={submit} noValidate>
          <button type="submit" className="primary">
            New world
          </button>
          <div className="start-more">
            <SettingsDrawer
              wishes={wishes}
              onWishes={(next) => {
                setError(null);
                onWishes(next);
              }}
              usualYears={size === "tiny" || size === "tiny-planet" ? 400 : 1500}
              seedError={error === null ? undefined : "seed-error"}
            />
            <label className="file-button">
              Open a file
              <input
                ref={file}
                type="file"
                className="visually-hidden"
                // A phone may refuse every file of a kind it does not know, so there it can be any.
                {...(navigator.maxTouchPoints > 0 ? {} : { accept: ".palimpsest" })}
                onChange={(e) => {
                  const chosen = e.currentTarget.files?.[0];
                  if (chosen) onFile(chosen);
                }}
              />
            </label>
          </div>
          <p id="seed-error" className="error" role="alert">
            {error}
          </p>
        </form>
      </div>
      <FirstMap
        onOpen={() => onStart({ seed: FIRST_MAP.seed, size: sizeOverride() ?? "standard" })}
      />
      <WorldList onOpen={onOpen} onLastGone={() => file.current?.focus()} />
    </main>
  );
}
