import { SettingsError, resolveSettings, type WorldSettingsInput } from "@palimpsest/core";
import { useState, type FormEvent } from "react";
import { newSeed } from "../worker/transfer.js";
import type { KeptWorld } from "../saves/kept-world.js";
import { WorldList } from "./WorldList.js";

/** Tests add `?size=tiny` to the address to get a small, quick world. */
function sizeOverride(): "tiny" | null {
  return new URLSearchParams(window.location.search).get("size") === "tiny" ? "tiny" : null;
}

interface Props {
  onStart: (input: WorldSettingsInput) => void;
  onOpen: (world: KeptWorld) => void;
  onFile: (file: File) => void;
}

export function StartScreen({ onStart, onOpen, onFile }: Props) {
  const [size, setSize] = useState<"standard" | "deep">("standard");
  const [seedText, setSeedText] = useState("");
  const [historyYears, setHistoryYears] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const selectedSize = sizeOverride() ?? size;
  const defaultHistoryYears = selectedSize === "tiny" ? 400 : 1500;
  const shownHistoryYears = historyYears ?? defaultHistoryYears;

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const seed = seedText.trim() === "" ? newSeed() : seedText;
    const input: WorldSettingsInput = {
      seed,
      size: selectedSize,
      ...(historyYears === null ? {} : { historyYears }),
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
        <div className="options">
          <label>
            <span>Size</span>
            <select value={size} onChange={(e) => setSize(e.target.value as "standard" | "deep")}>
              <option value="standard">Standard</option>
              <option value="deep">Deep (slower, richer)</option>
            </select>
          </label>
          <label>
            <span>Seed</span>
            <input
              type="text"
              value={seedText}
              placeholder="Chosen at random"
              spellCheck={false}
              autoComplete="off"
              aria-invalid={error !== null}
              aria-describedby={error !== null ? "seed-error" : undefined}
              onChange={(e) => {
                setSeedText(e.target.value);
                setError(null);
              }}
            />
          </label>
          <label className="history-option">
            <span>History length: {shownHistoryYears.toLocaleString("en-US")} years</span>
            <input
              type="range"
              aria-label="History length in years"
              min={100}
              max={3000}
              step={100}
              value={shownHistoryYears}
              onChange={(e) => setHistoryYears(Number(e.target.value))}
            />
          </label>
        </div>
        <p id="seed-error" className="error" role="alert">
          {error}
        </p>
      </form>
      <WorldList onOpen={onOpen} onFile={onFile} />
    </main>
  );
}
