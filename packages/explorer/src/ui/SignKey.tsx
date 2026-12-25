import { useId, useLayoutEffect, useRef, useState } from "react";
import { KEY_SCALE, SIGN_HEIGHT, SIGN_WIDTH, type Sign } from "../map/overlay/signs.js";
import { moveInList } from "./Legend.js";

interface Props {
  /** The signs that the map draws now; none need be told of while the key is folded and empty. */
  signs: readonly Sign[];
  /** Whether a closer look shows more of them. */
  hasMore: boolean;
  /** The sign that stands out until the next click, by its id. */
  kept: string | null;
  isOpen: boolean;
  onOpen: (isOpen: boolean) => void;
  onPoint: (sign: string | null) => void;
  onKeep: (sign: string | null) => void;
}

/**
 * What the small drawings on the map mean, under the legend: the signs that the map draws at the
 * zoom, in the view and in the year it shows, each as the map draws it. Pointing at one (or moving
 * the focus to it) makes it stand out on the map, and a click keeps it so until the next click on
 * it or Escape. The signs of the ground, such as hills and woods, are only named. Folded, it keeps
 * its heading, and the sign that stands out.
 */
export function SignKey({ signs, hasMore, kept, isOpen, onOpen, onPoint, onKeep }: Props) {
  const id = useId();
  const [last, setLast] = useState<string | null>(null);
  const listed = isOpen ? signs : signs.filter((s) => s.id === kept);
  const tools = listed.filter((s) => s.places !== null);
  const stop = (tools.find((s) => s.id === last) ?? tools.find((s) => s.id === kept) ?? tools[0])
    ?.id;
  return (
    <div
      className={isOpen ? "map-legend map-key is-open" : "map-legend map-key"}
      role="group"
      aria-label="Key to the map signs"
    >
      <div className="legend-head">
        <button
          type="button"
          className="legend-title"
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={() => onOpen(!isOpen)}
        >
          Map signs <span aria-hidden="true">{isOpen ? "▴" : "▾"}</span>
        </button>
      </div>
      <div id={id}>
        {listed.length > 0 && (
          <ul onKeyDown={moveInList}>
            {listed.map((sign) => (
              <li key={sign.id} className="legend-row">
                {sign.places === null ? (
                  <span className="legend-entry">
                    <Picture sign={sign} />
                    <span className="legend-text">{sign.text}</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="legend-entry"
                    tabIndex={sign.id === stop ? 0 : -1}
                    aria-pressed={sign.id === kept}
                    onClick={() => onKeep(sign.id === kept ? null : sign.id)}
                    // As in the legend: no finger, and only a pointer that moves.
                    onPointerMove={(e) => e.pointerType !== "touch" && onPoint(sign.id)}
                    onPointerLeave={() => onPoint(null)}
                    onFocus={(e) => {
                      setLast(sign.id);
                      if (e.currentTarget.matches(":focus-visible")) onPoint(sign.id);
                    }}
                    onBlur={() => onPoint(null)}
                  >
                    <Picture sign={sign} />
                    <span className="legend-text">{sign.text}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {isOpen && hasMore && <p className="legend-foot">Zoom in for more</p>}
      </div>
    </div>
  );
}

function Picture({ sign }: { sign: Sign }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const el = canvas.current!;
    const dpr = window.devicePixelRatio || 1;
    el.width = SIGN_WIDTH * dpr;
    el.height = SIGN_HEIGHT * dpr;
    sign.draw(el.getContext("2d")!, el.width / 2, el.height / 2, dpr * KEY_SCALE);
  }, [sign]);
  return (
    <canvas
      ref={canvas}
      className="sign"
      aria-hidden="true"
      style={{ width: SIGN_WIDTH, height: SIGN_HEIGHT }}
    />
  );
}
