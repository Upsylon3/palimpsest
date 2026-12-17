import type { EntityRef, YearState } from "@palimpsest/core";
import type { OverlayScene } from "../map/overlay/overlay-scene.js";
import { bandTint, TINTS } from "../map/overlay/render-overlay.js";

/**
 * The colour `ref` has on the map in `state`'s year, for the chip before its name, or null when it
 * has none there: in the political view a living realm's band tint (a vassal wears its
 * overlord's), and nothing for any other kind or a realm that is not alive.
 */
export function chipColour(
  scene: Pick<OverlayScene, "realmTint">,
  state: YearState,
  ref: EntityRef,
): string | null {
  if (ref.kind !== "realm" || state.realmAlive[ref.id] !== 1) return null;
  return TINTS[bandTint(scene, state, ref.id)] ?? null;
}
