/** What the reader looks at: the plan of a settlement, if one is open, or else the map. */
export function canvasInView(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('.plan-canvas[tabindex="0"]') ??
    document.querySelector<HTMLElement>(".map-canvas")
  );
}

/** Gives the focus back to what had it, or to what the reader looks at if that is gone. */
export function giveFocusBack(to: HTMLElement | null): void {
  // The map may be hidden under a plan that was opened since.
  const isThere = to?.isConnected && !to.matches(".map-canvas, .plan-canvas");
  (isThere ? to : canvasInView())?.focus();
}
