import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { lessMotion } from "../../map/motion.js";

/** How long the picture takes to fade (`.cover` in app.css), ms. */
const FADE_MS = 600;

export interface CoverProps {
  picture: HTMLCanvasElement;
  isDrawn: boolean;
  /** How far the map lies to the right of the picture, which has the world in the middle, CSS px. */
  aside: () => number;
}

/**
 * The last picture of a world in the making, over its map until that is drawn; then it moves over
 * the land of the map, and fades.
 */
export function Cover({ picture, isDrawn, aside }: CoverProps) {
  const box = useRef<HTMLDivElement>(null);
  const [isGone, setGone] = useState(false);
  // Measured once: the map may be on its way elsewhere while the picture fades.
  const shift = useRef(0);
  // Before the browser paints, so that the picture never leaves the screen.
  useLayoutEffect(() => {
    box.current?.replaceChildren(picture);
  }, [picture]);
  useEffect(() => {
    if (!isDrawn) return;
    const timer = window.setTimeout(() => setGone(true), lessMotion() ? 0 : FADE_MS);
    return () => window.clearTimeout(timer);
  }, [isDrawn]);
  if (isGone) return null;
  if (isDrawn) shift.current ||= aside();
  return (
    <div
      ref={box}
      className={isDrawn ? "cover fading" : "cover"}
      style={isDrawn ? { transform: `translateX(${shift.current}px)` } : undefined}
      aria-hidden="true"
    />
  );
}
