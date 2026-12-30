import { meshFromData } from "@palimpsest/core";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { createPaperPattern } from "../map/atlas/paper.js";
import { renderTile } from "../map/atlas/render-tile.js";
import type { Camera, Point, Viewport } from "../map/camera.js";
import {
  boxesOf,
  drawLitNames,
  drawMarks,
  litNames,
  type DrawnHighlight,
  type LitName,
} from "../map/highlight/draw.js";
import { highlightOf } from "../map/highlight/geometry.js";
import { drawLight, drawSign, lightOf, lightOfGood } from "../map/highlight/light.js";
import { labelStep, placeAt } from "../map/labels/at.js";
import { canvasMeasure, LABEL_FONT_FAMILY } from "../map/labels/draw-labels.js";
import type { PlacedLabel } from "../map/labels/place.js";
import { cssVar, type LitNames } from "../map/map-painter.js";
import { renderOverlayTile } from "../map/overlay/render-overlay.js";
import { lookOf } from "../map/style.js";
import { tileLevel, type TileKey } from "../map/tiles.js";
import { landmarkNear, settlementNear, type Hover } from "./map-info.js";
import type { Ground, StageProps } from "./stage.js";

/** The most (year, level, dpr) placements kept; a timeline drag asks for many years. */
const PLACEMENTS_KEPT = 48;

const dprNow = (): number => window.devicePixelRatio || 1;

/**
 * The map of a flat world in the year, the view and the style shown: the layers it is drawn from,
 * and what lies at a point of it.
 */
export function useFlatMap(
  { world, scene, overlay, tiles }: Ground,
  props: Pick<
    StageProps,
    "shown" | "map" | "colouring" | "coloured" | "lit" | "inset" | "labelExclusions"
  >,
) {
  const { map, colouring, coloured, lit, inset, labelExclusions } = props;
  const { year, state, view, style, only } = props.shown;
  const { yearStates } = map;
  const mesh = useMemo(() => meshFromData(world.geography.mesh), [world]);
  const size = useMemo(() => ({ width: mesh.width, height: mesh.height }), [mesh]);
  const look = lookOf(style, view === "land");
  // With the tile worker the scene's buffers are the worker's, but for its shores and rivers:
  // nothing here may draw from them.
  const drawTile = useMemo(() => {
    if (tiles) return undefined;
    const paper = createPaperPattern(document.createElement("canvas").getContext("2d")!);
    return (ctx: CanvasRenderingContext2D, key: TileKey): void =>
      renderTile(ctx, scene, size, key, paper, look);
  }, [scene, size, tiles, look]);
  const drawOverlay = useMemo(
    () =>
      (ctx: CanvasRenderingContext2D, key: TileKey): boolean =>
        renderOverlayTile(ctx, overlay, world, state, key, dprNow(), coloured, style),
    [overlay, world, state, coloured, style],
  );

  // The names: placed per (year, level, dpr) the first time they are wanted, then kept.
  const measure = useMemo(() => canvasMeasure(cssVar("--serif", LABEL_FONT_FAMILY)), []);
  const placements = useRef(new Map<string, PlacedLabel[]>());
  useEffect(() => placements.current.clear(), [world, overlay]);
  const labels = useMemo(
    () =>
      (level: number, dpr: number, scale: number): PlacedLabel[] => {
        const { step } = labelStep(scale);
        // The other views name the same things.
        const names = view === "trade" || view === "land" ? view : "political";
        const key = `${state.year}/${level}/${dpr}/${step}/${names}`;
        const kept = placements.current.get(key);
        if (kept !== undefined) return kept;
        const placed = placeAt(world, overlay, state, level, dpr, scale, measure, names);
        placements.current.set(key, placed);
        if (placements.current.size > PLACEMENTS_KEPT) {
          placements.current.delete(placements.current.keys().next().value!);
        }
        return placed;
      },
    [world, overlay, state, size, measure, view],
  );
  // A realm's name slides only where its box stays off the other realms' land in the year shown.
  const labelInRealm = useMemo(
    () =>
      (realm: number, x: number, y: number): boolean | null => {
        const cell = mesh.cellAt(x, y);
        const province = cell < 0 ? -1 : (world.provinces.provinceOf[cell] ?? -1);
        const owner = province < 0 ? -1 : (state.provinceOwner[province] ?? -1);
        return owner < 0 ? null : owner === realm;
      },
    [mesh, world, state],
  );

  // What is lit, drawn each frame; the test hook reads the names drawn last.
  const namesLit = useRef<readonly LitName[]>([]);
  const drawHighlights = useCallback(
    (ctx: CanvasRenderingContext2D, camera: Camera, vp: Viewport, family: string): LitNames => {
      const { subject, isStory, named, entry, sign } = lit;
      if (entry !== null) {
        const { id, colour, good } = entry;
        const light =
          good === null
            ? lightOf(world, overlay, state, colouring, id, colour)
            : lightOfGood(highlightOf(world, overlay, yearStates, good, year), colour);
        const isFilled = style === "painted" && only === null && good === null;
        drawLight(ctx, light, overlay, camera, vp, view, style, isFilled);
      } else if (sign?.places) drawSign(ctx, sign.places(), overlay, camera, vp, style);
      const items: DrawnHighlight[] = [];
      if (subject !== null) {
        const highlight = highlightOf(world, overlay, yearStates, subject, year);
        items.push({ highlight, strength: isStory ? "story" : "follow" });
      }
      if (named !== null) {
        const highlight = highlightOf(world, overlay, yearStates, named, year);
        items.push({ highlight, strength: "hover" });
      }
      drawMarks(ctx, items, overlay, camera, vp);
      const names = litNames(items, camera, vp, inset());
      namesLit.current = names;
      return {
        of: names.map((n) => n.ref),
        boxes: boxesOf(ctx, names, family),
        draw: () => drawLitNames(ctx, names, family),
      };
    },
    [world, overlay, state, year, colouring, view, style, only, yearStates, lit, inset],
  );

  // What is at a point (km) of the map, for a reader so close: the settlement and the landmark
  // whose drawn signs are within reach, and the cell.
  const under = useCallback(
    ({ x, y }: Point, scale: number): Hover => {
      const dpr = dprNow();
      const level = tileLevel(scale, dpr, size);
      const { state, view } = map.now.current;
      const settlement = settlementNear(world, overlay, state, level, scale, x, y, dpr);
      const landmark = landmarkNear(world, overlay, state, level, scale, x, y, dpr, view);
      // What stands on the shore may be drawn over the cell beside its own; a canal is no one spot.
      const { settlements, landmarks } = world.society.history;
      const work = landmarks[landmark];
      const seen = settlements[settlement] ?? (work?.course.length === 0 ? work : undefined);
      return { cell: seen?.cell ?? mesh.cellAt(x, y), settlement, landmark };
    },
    [mesh, world, overlay, size, map],
  );

  return {
    size,
    measure,
    namesLit,
    under,
    layers: {
      ...{ drawTile, tileSource: tiles, look, drawOverlay },
      ...{ labels, labelExclusions, labelInRealm, drawHighlights },
    },
  };
}
