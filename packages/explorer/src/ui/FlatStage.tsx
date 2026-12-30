import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  asideCamera,
  fitCamera,
  type Bounds,
  type Camera,
  type Point,
  type Viewport,
} from "../map/camera.js";
import { highlightOf } from "../map/highlight/geometry.js";
import { MapView, type MapGoal } from "../map/MapView.js";
import { boundsOfProvinces, landBounds } from "../map/overlay/overlay-scene.js";
import { installTestHook, TEST_HOOK } from "../test-hook.js";
import { NOTHING_UNDER, refUnder } from "./map-info.js";
import { mapTestHook } from "./map-test-hook.js";
import { Cover } from "./show/Cover.js";
import type { Ground, StageProps } from "./stage.js";
import { useFlatMap } from "./use-flat-map.js";
import type { Goal, Whole } from "./use-map-state.js";

/** Air between the legend and the land of the whole map, CSS px. */
const LEGEND_AIR = 12;

/** A flat world on the screen: its map, and what the reader does on it. */
export function FlatStage({ ground, ...props }: StageProps & { ground: Ground }) {
  const { shown, map, flight, coloured, screen, labelExclusions, plan, flat, cover } = props;
  const { applications, onHover, onScale, onDrawn } = props;
  const { world, overlay, tiles } = ground;
  const { year, state, style } = shown;
  const { size, measure, namesLit, under, layers } = useFlatMap(ground, props);
  const camera = useRef<Camera | null>(null);
  const [isDrawn, setDrawn] = useState(false);

  const { drawTile, drawOverlay, labels, labelInRealm, look } = layers;
  // What is drawn now, for what runs outside a render.
  const drawing = useRef({ drawOverlay, labels, labelInRealm, coloured, style, look });
  drawing.current = { drawOverlay, labels, labelInRealm, coloured, style, look };
  useEffect(() => {
    // The whole hook, and what it needs, is behind the constant, so production builds drop it.
    if (!TEST_HOOK) return;
    return installTestHook(
      mapTestHook({
        ...{ world, overlay, size, map, tiles, drawTile, measure, labelExclusions, drawing },
        ...{ camera, highlightDrawn: namesLit, applications, plan },
      }),
    );
  }, [world, overlay, size, map, tiles, drawTile, measure, labelExclusions, plan]);

  const onCameraChange = useCallback(
    (c: Camera) => {
      camera.current = c;
      flat.current = { ground, camera: c, hasPlanOf: () => true };
      onScale(c.scale);
      map.cameraReady();
    },
    [ground, flat, onScale, map],
  );

  // What is under the pointer is read again when the pointer moves, the camera moves under it or
  // the year changes: that in a layout effect, so that it never shows a settlement that year has
  // thinned away.
  const pointer = useRef<Point | null>(null);
  const readHover = useCallback(() => {
    const [at, c] = [pointer.current, camera.current];
    onHover(at === null || c === null ? NOTHING_UNDER : under(at, c.scale));
  }, [under, onHover]);
  const point = useCallback(
    (x: number, y: number) => {
      pointer.current = Number.isNaN(x) ? null : { x, y };
      readHover();
    },
    [readHover],
  );
  useLayoutEffect(readHover, [state, readHover]);

  // A click opens what the card at the pointer tells of.
  const pick = useCallback(
    (x: number, y: number) => {
      if (camera.current === null) return;
      const ref = refUnder(world, under({ x, y }, camera.current.scale));
      if (ref !== null) map.pick(ref, { x, y, z: 0 });
    },
    [world, under, map],
  );

  // The whole map, with its land beside the legend as far as there is room.
  const land = useMemo(() => landBounds(overlay), [overlay]);
  const home = useCallback(
    (vp: Viewport): Camera => {
      const legend = screen.current?.querySelector(".map-legend ul")?.getBoundingClientRect();
      const left = screen.current?.getBoundingClientRect().left ?? 0;
      if (legend === undefined) return fitCamera(size, vp);
      const inset = { left: legend.right - left + LEGEND_AIR, top: 0, right: 0, bottom: 0 };
      return asideCamera(size, vp, inset, land);
    },
    [size, land, screen],
  );
  const flyTo = useMemo(() => {
    if (flight === null) return null;
    const boundsOf = (whole: Whole | null): Bounds | null => {
      if (whole === null) return null;
      if (!("kind" in whole)) return boundsOfProvinces(overlay, whole);
      return highlightOf(world, overlay, map.yearStates, whole, map.now.current.year).bounds;
    };
    const wayTo = (goal: Goal): MapGoal => {
      if ("at" in goal) return goal.at;
      if ("whole" in goal) return { bounds: boundsOf(goal.whole) };
      if (!("sign" in goal)) return goal;
      const [x, y] = overlay.settlementXY.subarray(2 * goal.sign);
      return { x: x!, y: y!, isClosest: true };
    };
    return { ...wayTo(flight), key: flight.key, inset: flight.inset };
  }, [world, overlay, map, flight]);

  return (
    <>
      <MapView
        world={size}
        {...layers}
        labelRedrawKey={props.controlsKey}
        {...props.keys}
        onHover={point}
        onPick={props.opensPages ? pick : undefined}
        onZoomPast={plan.zoomPast}
        hidden={props.isCovered}
        flyTo={flyTo}
        home={home}
        onLanded={props.onLanded}
        onTakenOver={props.onTakenOver}
        onDrawn={() => {
          setDrawn(true);
          onDrawn(year);
        }}
        onCameraChange={onCameraChange}
      />
      {cover && (
        <Cover
          picture={cover}
          isDrawn={isDrawn}
          aside={() => {
            const at = camera.current;
            return at === null ? 0 : (size.width / 2 - at.centerX) * at.scale;
          }}
        />
      )}
    </>
  );
}
