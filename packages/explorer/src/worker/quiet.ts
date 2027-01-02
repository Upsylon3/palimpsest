/** So long at most the page works on something before it draws again, ms. */
const SLICE_MS = 8;
/** Something that somebody waits for is not put off for longer than this, ms. */
const PATIENCE_MS = 50;
/** How many such things wait for a quiet moment. */
let urgent = 0;

/**
 * Runs something when the page has nothing to draw, and soon in any case. It should stop at `until`.
 * With `canWait` it is put off as long as there is anything else to do.
 */
export function whenQuiet(work: (until: number) => void, canWait = false): void {
  if (typeof requestIdleCallback !== "function") {
    setTimeout(() => work(performance.now() + SLICE_MS));
    return;
  }
  const run = (deadline: IdleDeadline): void => {
    if (!canWait) urgent--;
    else if (urgent > 0) return void requestIdleCallback(run);
    const left = deadline.didTimeout ? SLICE_MS : Math.min(SLICE_MS, deadline.timeRemaining());
    work(performance.now() + left);
  };
  if (!canWait) urgent++;
  requestIdleCallback(run, canWait ? {} : { timeout: PATIENCE_MS });
}

/** Takes steps of something until that has none left or the time is up, and tells which. */
export function stepUntil(steps: Iterator<unknown, unknown>, until: number): boolean {
  do {
    if (steps.next().done === true) return true;
  } while (performance.now() < until);
  return false;
}

/** Takes all steps of something in quiet moments, a few at a time. */
export async function quietly(steps: Iterator<unknown, unknown>, canWait?: boolean): Promise<void> {
  let isDone = false;
  while (!isDone) {
    const until = await new Promise<number>((resolve) => whenQuiet(resolve, canWait));
    isDone = stepUntil(steps, until);
  }
}
