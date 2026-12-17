import { useRef } from "react";
import { MAP_VIEWS, type MapViewKind } from "../map/overlay/views.js";

interface Props {
  view: MapViewKind;
  onView: (view: MapViewKind) => void;
}

/**
 * The map views as a radio group ("Map view") under the zoom buttons: one tab stop, the arrow
 * keys (and Home, End) move to and pick the next view, as radio buttons do. Each button's title
 * names its key on the map.
 */
export function ViewSwitcher({ view, onView }: Props) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const pick = (i: number): void => {
    const n = MAP_VIEWS.length;
    const at = (i + n) % n;
    onView(MAP_VIEWS[at]!.kind);
    buttons.current[at]?.focus();
  };
  return (
    <div className="view-switcher" role="radiogroup" aria-label="Map view">
      {MAP_VIEWS.map((v, i) => (
        <button
          key={v.kind}
          ref={(el) => {
            buttons.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={v.kind === view}
          tabIndex={v.kind === view ? 0 : -1}
          title={`${v.label} (${v.key})`}
          onClick={() => onView(v.kind)}
          onKeyDown={(e) => {
            const to =
              e.key === "ArrowDown" || e.key === "ArrowRight"
                ? i + 1
                : e.key === "ArrowUp" || e.key === "ArrowLeft"
                  ? i - 1
                  : e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? MAP_VIEWS.length - 1
                      : null;
            if (to === null) return;
            e.preventDefault();
            pick(to);
          }}
        >
          {v.label}
        </button>
      ))}
    </div>
  );
}
