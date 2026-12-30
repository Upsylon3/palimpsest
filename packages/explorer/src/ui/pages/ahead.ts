import { readAhead, type World } from "@palimpsest/core";
import { useEffect } from "react";
import { laterSteps } from "../../worker/later.js";
import { quietly, stepUntil } from "../../worker/quiet.js";
import { setters } from "./facts/why.js";

/** All that the pages need of the whole record of a world, a few ms at a time. */
function* pagesAhead(world: World): Generator<void, void> {
  yield* setters.ahead(world);
  yield* readAhead(world);
}

/** So long the page reads on at a time while the reader waits for a world anyway, ms. */
const STRETCH_MS = 40;

/** Reads all of it before a planet is shown: its first page would stop the screen for two seconds. */
export async function readFirst(world: World): Promise<void> {
  const steps = pagesAhead(world);
  const later = laterSteps();
  while (!stepUntil(steps, performance.now() + STRETCH_MS))
    await new Promise<void>((resolve) => later(resolve));
}

/** Reads what the pages need of the whole record while there is nothing else to do. */
export function useReadAhead(world: World): void {
  useEffect(() => {
    const steps = pagesAhead(world);
    void quietly(steps, true);
    return () => void steps.return();
  }, [world]);
}
