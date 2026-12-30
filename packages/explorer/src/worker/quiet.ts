/** So long the page works on something before it draws again, ms, and waits for a quiet moment at most. */
export const SLICE_MS = 8;
const PATIENCE_MS = 50;

/** Runs something when the page has nothing to draw, or soon in any case. */
export function whenQuiet(work: () => void): void {
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(work, { timeout: PATIENCE_MS });
  } else setTimeout(work);
}

/** Takes all steps of something, a few ms at a time, while the page has nothing to draw. */
export async function quietly(steps: Iterator<unknown, unknown>): Promise<void> {
  for (;;) {
    await new Promise<void>((resolve) => whenQuiet(resolve));
    const end = performance.now() + SLICE_MS;
    while (performance.now() < end) if (steps.next().done === true) return;
  }
}
