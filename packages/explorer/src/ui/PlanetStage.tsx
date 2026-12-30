import { meshFromData, type Place } from "@palimpsest/core";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { provinceColours, wayColours } from "../globe/colours.js";
import type { GlobeCamera } from "../globe/globe-camera.js";
import { createGlobeNames } from "../globe/globe-names.js";
import { GlobeView, type GlobeFlight } from "../globe/GlobeView.js";
import { homeOf } from "../globe/home.js";
import type { GlobeLook } from "../globe/look.js";
import { canvasMeasure, LABEL_FONT_FAMILY } from "../map/labels/draw-labels.js";
import { cssVar } from "../map/map-painter.js";
import { installTestHook, TEST_HOOK } from "../test-hook.js";
import type { MadePlanet } from "../worker/protocol.js";
import { NOTHING_UNDER, refUnder, type Hover } from "./map-info.js";
import { planetTestHook } from "./map-test-hook.js";
import type { Ground, StageProps } from "./stage.js";

interface Props extends StageProps {
  made: MadePlanet;
  /** Another sheet lies open, or none. */
  onSheet: (ground: Ground | null) => void;
}

/** A planet on the screen: its globe, and what the reader does on it. */
export function PlanetStage({ made, ...props }: Props) {
  const { world, faces, atlas } = made;
  const { shown, map, flight, coloured, isPlaying, plan, applications } = props;
  const { onHover, onScale } = props;
  const { state, view, style, only } = shown;
  const mesh = useMemo(() => {
    const mesh = meshFromData(world.geography.mesh);
    if (mesh.kind !== "round") throw new TypeError("a flat map has no globe");
    return mesh;
  }, [world]);
  const home = useMemo(() => homeOf(world, atlas, faces), [world, atlas, faces]);
  const camera = useRef<GlobeCamera | null>(null);

  const colours = useMemo(
    () => ({
      regions: provinceColours(coloured, state),
      ways: view === "trade" ? wayColours(world, faces.lines, coloured, state) : null,
    }),
    [world, faces, coloured, state, view],
  );
  const look = useMemo(
    (): GlobeLook => ({ kind: view, style, under: null, isAlone: only !== null, lit: null }),
    [view, style, only],
  );
  const namesIn = useMemo(
    () => createGlobeNames(world, faces, canvasMeasure(cssVar("--serif", LABEL_FONT_FAMILY))),
    [world, faces],
  );
  const names = useCallback(
    (kmPerPx: number) => namesIn(state, kmPerPx, view, isPlaying),
    [namesIn, state, view, isPlaying],
  );

  useEffect(() => {
    // The whole hook, and what it needs, is behind the constant, so production builds drop it.
    if (!TEST_HOOK) return;
    return installTestHook(planetTestHook({ world, map, camera, applications, plan }));
  }, [world, map, applications, plan]);

  const onCameraChange = useCallback(
    (c: GlobeCamera) => {
      camera.current = c;
      onScale(1 / c.kmPerPx);
      map.cameraReady();
    },
    [onScale, map],
  );

  /** What is at a place of the unit sphere. */
  const last = useRef(-1);
  const under = useCallback(
    (place: Place): Hover => {
      last.current = mesh.cellAt(place, last.current);
      return { cell: last.current, settlement: -1, landmark: -1 };
    },
    [mesh],
  );
  // What is under the pointer is read again when the year changes, too.
  const pointer = useRef<Place | null>(null);
  const readHover = useCallback(
    () => onHover(pointer.current === null ? NOTHING_UNDER : under(pointer.current)),
    [under, onHover],
  );
  const point = useCallback(
    (place: Place | null) => {
      pointer.current = place;
      readHover();
    },
    [readHover],
  );
  useLayoutEffect(readHover, [state, readHover]);
  const pick = (place: Place): void => {
    const ref = refUnder(world, under(place));
    if (ref !== null) map.pick(ref, onPlanet(place, faces.radius));
  };

  const flyTo = useMemo((): (GlobeFlight & Pick<NonNullable<typeof flight>, "inset">) | null => {
    if (flight === null) return null;
    const { key, inset } = flight;
    if ("at" in flight) return { key, inset, at: onPlanet(flight.at, 1 / faces.radius) };
    return { key, inset, whole: true };
  }, [flight, faces]);

  return (
    <GlobeView
      {...{ faces, colours, look, names, isPlaying, home, flyTo, onCameraChange }}
      hidden={props.isCovered}
      {...props.keys}
      onHover={point}
      {...(props.opensPages ? { onPick: pick } : {})}
      onLanded={props.onLanded}
      onTakenOver={props.onTakenOver}
      onDrawn={() => props.onDrawn(state.year)}
    />
  );
}

const onPlanet = ({ x, y, z }: Place, k: number): Place => ({ x: x * k, y: y * k, z: z * k });
