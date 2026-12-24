import type { EntityRef, YearState } from "@palimpsest/core";
import type { OverlayScene } from "../map/overlay/overlay-scene.js";
import { bandTint, TINTS } from "../map/overlay/render-overlay.js";
import type { ViewColouring } from "../map/overlay/views.js";

/** Per view colouring (one per view and year), the groups some province belongs to. */
const held = new WeakMap<ViewColouring, Set<number>>();

function groupsHeld(view: ViewColouring, provinces: number): Set<number> {
  let groups = held.get(view);
  if (groups === undefined) {
    groups = new Set();
    for (let p = 0; p < provinces; p++) groups.add(view.groupOf(p));
    held.set(view, groups);
  }
  return groups;
}

/**
 * The colour `ref` has on the map in `state`'s year and `view` (the political view when left
 * out), for the chip before its name, or null when it has none there:
 * - political and painted: a living realm's tint (a vassal wears its overlord's);
 * - faith and peoples: a faith or people that holds a province, in its colour;
 * - wealth: a living realm, in its wealth step's colour;
 * - population: a province with anyone in it, in its density step's colour;
 * - trade: an open route, in its main good's ink.
 * Every other kind has none.
 */
export function chipColour(
  scene: Pick<OverlayScene, "realmTint">,
  state: YearState,
  ref: EntityRef,
  view?: ViewColouring,
): string | null {
  const alive = ref.kind === "realm" && state.realmAlive[ref.id] === 1;
  switch (view?.kind ?? "political") {
    case "political":
    case "painted":
      return alive ? (TINTS[bandTint(scene, state, ref.id)] ?? null) : null;
    case "faith":
    case "peoples": {
      const kind = view!.kind === "faith" ? "religion" : "people";
      if (ref.kind !== kind) return null;
      return groupsHeld(view!, state.provinceOwner.length).has(ref.id)
        ? view!.colourOf(ref.id)
        : null;
    }
    case "wealth":
      return alive ? view!.colourOf(ref.id) : null;
    case "population": {
      if (ref.kind !== "province") return null;
      const step = view!.groupOf(ref.id);
      return step >= 0 ? view!.colourOf(step) : null;
    }
    case "trade":
      return ref.kind === "route" && state.routeActive[ref.id] === 1
        ? view!.colourOf(ref.id)
        : null;
  }
}
