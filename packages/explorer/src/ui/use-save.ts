import { isRound, piecesOf, type World } from "@palimpsest/core";
import { useCallback, useEffect, useState } from "react";
import { keptWorldOf } from "../saves/kept-world.js";
import { pack } from "../saves/pack.js";
import { changeWorld, findWorld, isFull, keepWorld, onWorldsChange } from "../saves/store.js";
import type { Kept } from "../worker/client.js";

export interface Saving {
  state: "unsaved" | "saving" | "saved";
  /** Why the world is not kept, until dismissed. */
  problem: string | null;
  save(): void;
  dismiss(): void;
}

// In another tab, since leaving the map would lose the world.
const NO_ROOM =
  "This browser has no room left for this world. Free some space, or delete a saved world on the start page in another tab, then save again.";
const REFUSED =
  "This browser does not let Palimpsest keep worlds. A private window or a setting that blocks site data can be the cause.";
/** A planet takes minutes to make: that it is not kept is said before Save is pressed. */
const LOST = {
  full: "This browser has no room to keep this planet. It is gone when this tab closes. Its link makes it again.",
  refused:
    "This browser does not let Palimpsest keep this planet. It is gone when this tab closes. Its link makes it again.",
};

/** Asks the browser not to clear the saved worlds by itself when its disk runs short. */
export function askToPersist(): void {
  void navigator.storage?.persist?.().catch(() => false);
}

/**
 * Whether the world on screen is saved, and Save. `kept` gives the world's entry once the worker
 * has stored it: a save waits for that. When it is not in the store (no room, or another tab let
 * go of it since) it is stored again from memory. `wasSaved` is what the button says until then.
 */
export function useSave(world: World, kept: Promise<Kept | null>, wasSaved: boolean): Saving {
  const [state, setState] = useState<Saving["state"]>(wasSaved ? "saved" : "unsaved");
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let shown = true;
    void kept.then((it) => {
      if (shown && it?.problem !== undefined && isRound(world.settings.size))
        setProblem(LOST[it.problem]);
    });
    const read = async (): Promise<void> => {
      const { id } = (await kept)?.world ?? keptWorldOf(world);
      const saved = (await findWorld(id).catch(() => null))?.saved ?? false;
      if (shown) setState((was) => (was === "saving" ? was : saved ? "saved" : "unsaved"));
    };
    void read();
    const stop = onWorldsChange(() => void read());
    return () => {
      shown = false;
      stop();
    };
  }, [world, kept]);

  const save = useCallback(() => {
    const store = async (): Promise<void> => {
      const entry = (await kept)?.world ?? keptWorldOf(world);
      if (await changeWorld(entry.id, { saved: true })) return;
      const now = { ...entry, saved: true, opened: Date.now() };
      await keepWorld(now, await pack(piecesOf(world)));
    };
    setState("saving");
    setProblem(null);
    store().then(
      () => {
        setState("saved");
        askToPersist();
      },
      (error: unknown) => {
        console.warn("Palimpsest: this world could not be saved", error);
        setState("unsaved");
        setProblem(isFull(error) ? NO_ROOM : REFUSED);
      },
    );
  }, [world, kept]);

  return { state, problem, save, dismiss: useCallback(() => setProblem(null), []) };
}
