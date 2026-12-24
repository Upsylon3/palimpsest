/** What the reader looks at: the plan of a settlement, if one is open, or else the map. */
export function canvasInView(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('.plan-canvas[tabindex="0"]') ??
    document.querySelector<HTMLElement>(".map-canvas")
  );
}
