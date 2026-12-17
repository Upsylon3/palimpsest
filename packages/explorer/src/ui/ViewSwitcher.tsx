import { MAP_VIEWS, type MapViewKind } from "../map/overlay/views.js";
import { RadioRow } from "./RadioRow.js";

const OPTIONS = MAP_VIEWS.map((v) => ({
  value: v.kind,
  label: v.label,
  title: `${v.label} (${v.key})`,
}));

/**
 * The map views as a radio group ("Map view") under the zoom buttons; each button's title names
 * its key on the map.
 */
export function ViewSwitcher({
  view,
  onView,
}: {
  view: MapViewKind;
  onView: (view: MapViewKind) => void;
}) {
  return (
    <RadioRow
      label="Map view"
      className="view-switcher"
      options={OPTIONS}
      value={view}
      onChange={onView}
    />
  );
}
