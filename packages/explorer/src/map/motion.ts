/** Whether the reader's system asks for less motion: the map then jumps instead of flying. */
export const lessMotion = (): boolean =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
