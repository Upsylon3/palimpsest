import type { FlatWorld, YearState } from "@palimpsest/core";
import type { OverlayScene } from "../overlay/overlay-scene.js";
import type { MapViewKind } from "../overlay/views.js";
import { baseScale } from "../tiles.js";
import { labelCandidates } from "./candidates.js";
import { modelMeasure, type TextMeasure } from "./measure.js";
import { placeLabels, type PlacedLabel } from "./place.js";

/** Steps per octave of scale: a placement serves a camera scale at most 2^(1/4) (19%) above its own. */
export const SCALE_STEPS = 4;

/**
 * The scale a placement is made for at a camera scale (CSS px per km), and its step number: the
 * camera's scale rounded down on a grid of 4 steps to the octave, the same for every dpr and level.
 * The names are placed at that scale, so they never take up less room on screen than they were
 * given and are always drawn at their full size; the step is part of the placement's cache key.
 */
export function labelStep(scale: number): { step: number; scale: number } {
  const step = Math.floor(Math.log2(scale) * SCALE_STEPS + 1e-9);
  return { step, scale: 2 ** (step / SCALE_STEPS) };
}

/** The names placed for a camera at `scale` (CSS px per km) at tile `level` and device pixel ratio `dpr`, in the map's `view`. */
export function placeAt(
  world: FlatWorld,
  overlay: OverlayScene,
  state: YearState,
  level: number,
  dpr: number,
  scale: number,
  measure: TextMeasure = modelMeasure,
  view: MapViewKind = "political",
): PlacedLabel[] {
  const dims = { width: world.geography.mesh.width, height: world.geography.mesh.height };
  const at = labelStep(scale).scale;
  const candidates = labelCandidates(world, overlay, state, level, dpr, at, measure, view);
  return placeLabels(candidates, level, baseScale(dims) / dpr, measure, at, [
    0,
    0,
    dims.width,
    dims.height,
  ]);
}
