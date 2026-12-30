import { readAhead, type World } from "@palimpsest/core";
import { useEffect } from "react";
import { quietly } from "../../worker/quiet.js";
import { setters } from "./facts/why.js";

/** All that the pages need of the whole record of a world, a few ms at a time. */
function* pagesAhead(world: World): Generator<void, void> {
  yield* setters.ahead(world);
  yield* readAhead(world);
}

/**
 * Reads what the pages need of the whole record while there is nothing else to do: the first page
 * of a planet would take two seconds to open.
 */
export function useReadAhead(world: World): void {
  useEffect(() => {
    const steps = pagesAhead(world);
    void quietly(steps, true);
    return () => void steps.return();
  }, [world]);
}
