import { SettingsError, resolveSettings, type WorldSettingsInput } from "@palimpsest/core";
import { useState, type FormEvent } from "react";
import { newSeed } from "../worker/transfer.js";
import type { KeptWorld } from "../saves/kept-world.js";
import { SettingsDrawer, type Wishes } from "./SettingsDrawer.js";
import { WorldList } from "./WorldList.js";

/** Tests add `?size=tiny` to the address to get a small, quick world. */
function sizeOverride(): "tiny" | null {
  return new URLSearchParams(window.location.search).get("size") === "tiny" ? "tiny" : null;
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
    <main className="screen start">
      <h1>Palimpsest</h1>
      <p className="lede">A world with a history, drawn as an atlas.</p>
      <form onSubmit={submit} noValidate>
        <button type="submit" className="primary">
          New world
        </button>
        <SettingsDrawer
          wishes={wishes}
          onWishes={(next) => {
            setError(null);
            onWishes(next);
          }}
          usualYears={size === "tiny" ? 400 : 1500}
          seedError={error === null ? undefined : "seed-error"}
        />
        <p id="seed-error" className="error" role="alert">
          {error}
        </p>
      </form>
      <WorldList onOpen={onOpen} onFile={onFile} />
    </main>
  );
}
