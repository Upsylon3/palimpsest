import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { lessMotion } from "../../map/motion.js";

/** How long the picture takes to fade (`.cover` in app.css), ms. */
const FADE_MS = 600;

/** The last picture of a world in the making, over its map until that is drawn; then it fades. */
export function Cover({ picture, isDrawn }: { picture: HTMLCanvasElement; isDrawn: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [isGone, setGone] = useState(false);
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
  return <div ref={box} className={isDrawn ? "cover fading" : "cover"} aria-hidden="true" />;
}
