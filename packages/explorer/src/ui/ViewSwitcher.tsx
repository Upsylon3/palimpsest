import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { MAP_VIEWS, type MapViewKind } from "../map/overlay/views.js";
import { MAP_STYLES, type MapStyle } from "../map/style.js";
import { RadioRow } from "./RadioRow.js";

const OPTIONS = MAP_VIEWS.map((v) => ({
  value: v.kind,
  label: v.label,
  title: `${v.label} (${v.key})`,
}));

const STYLES = MAP_STYLES.map((s) => ({
  value: s.style,
  label: s.label,
  title: `${s.label} map (P changes it)`,
}));

/**
 * The map's view under the zoom buttons: one button that names it ("Map view: Political") and
 * opens the views as a radio group below it, and beside it the two styles the map is drawn in. The
 * arrow keys in the list change the view as they move; a click, Enter or Space on a view, Escape or
 * a click elsewhere closes it. Closed, it keeps to one line, so the names of the land along the
 * map's left edge are not hidden behind seven buttons. On the map, the keys 1 to 7 change the view
 * without it, and P the style. `children` (the view's legend) come under it while the list is
 * closed, so the key to the colours sits by the control that chose them and never meets the
 * timeline's bar.
 */
export function ViewSwitcher({
  view,
  onView,
  style,
  onStyle,
  children,
}: {
  view: MapViewKind;
  onView: (view: MapViewKind) => void;
  style: MapStyle;
  onStyle: (style: MapStyle) => void;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const label = MAP_VIEWS.find((v) => v.kind === view)?.label ?? view;
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [open]);
  const close = (): void => {
    setOpen(false);
    toggle.current?.focus();
  };
  return (
    <div
      className="view-switcher"
      onBlur={(e) => {
        if (open && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
    >
      <div className="view-row">
        <button
          ref={toggle}
          type="button"
          className="view-toggle"
          aria-label={`Map view: ${label}`}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          title="Map view (keys 1 to 7)"
          onClick={() => setOpen((was) => !was)}
        >
          {label} <span aria-hidden="true">▾</span>
        </button>
        <RadioRow
          label="Map style"
          className="style-switch"
          options={STYLES}
          value={style}
          onChange={onStyle}
        />
      </div>
      {open && (
        // A click on a view (or Enter or Space, which click it) closes the list; the arrows do not.
        <div id={id} ref={list} onClick={close}>
          <RadioRow
            label="Map view"
            className="view-list"
            options={OPTIONS}
            value={view}
            onChange={onView}
          />
        </div>
      )}
      {!open && children}
    </div>
  );
}
