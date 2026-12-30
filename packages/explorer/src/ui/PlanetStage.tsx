import {
  meshFromData,
  NO_SHEET,
  onSheet,
  type EntityRef,
  type Place,
  type RoundMesh,
} from "@palimpsest/core";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { provinceColours, wayColours } from "../globe/colours.js";
import { isUpright, northOf, turnedFrom, type GlobeCamera } from "../globe/globe-camera.js";
import { createGlobeNames } from "../globe/globe-names.js";
import { GlobeView, type GlobeFlight } from "../globe/GlobeView.js";
import { homeOf } from "../globe/home.js";
import {
  entryOnGlobe,
  lightOnGlobe,
  markedLands,
  markedWays,
  type LitOnGlobe,
} from "../globe/lights.js";
import type { Viewport } from "../map/camera.js";
import { highlightOf } from "../map/highlight/geometry.js";
import type { HighlightStrength } from "../map/highlight/ink.js";
import { canvasMeasure, LABEL_FONT_FAMILY } from "../map/labels/draw-labels.js";
import { cssVar } from "../map/map-painter.js";
import { sheetCamera, sheetFor } from "../sheets/passing.js";
import type { OpenSheet, SheetShelf } from "../sheets/sheet-client.js";
import { installTestHook, TEST_HOOK } from "../test-hook.js";
import type { MadePlanet } from "../worker/protocol.js";
import { NOTHING_UNDER, refUnder, type Hover } from "./map-info.js";
import { planetTestHook } from "./map-test-hook.js";
import { planetGoals } from "./planet-goals.js";
import { refOnSheet, SheetLayer, type Layer } from "./SheetLayer.js";
import type { Ground, StageProps } from "./stage.js";
import type { Whole } from "./use-map-state.js";

/** What the reader waits for: the map of a land that is being drawn, or that cannot be drawn. */
export type Wait = "drawing" | "failed" | null;

interface Props extends StageProps {
  made: MadePlanet;
  shelf: SheetShelf;
  /** Another sheet lies open, or none. */
  onSheet: (ground: Ground | null) => void;
  onWait: (wait: Wait) => void;
  /** How far north is turned from what is up, radians, clockwise. */
  onNorth: (by: number) => void;
}

/**
 * Once the globe has not moved for so long, ms, the sheet under the middle of the view and the next
 * one are made ready: longer than it takes to turn it on, and than a sheet takes to go.
 */
const AHEAD_MS = 700;
/** The reader is told of a land that is being drawn once it has kept them waiting for so long, ms. */
const PATIENCE_MS = 400;

/** A planet on the screen: its globe, the sheets of its lands, and what the reader does on them. */
export function PlanetStage({ made, shelf, onSheet: onOpen, ...props }: Props) {
  const { world, faces, atlas } = made;
  const { shown, map, flight, colouring, coloured, lit, isPlaying } = props;
  const { plan, applications, flat, onHover, onScale, onWait, onNorth } = props;
  const { year, state, view, style, only } = shown;
  const { yearStates } = map;
  const { radius } = faces;
  /** The sheet that a town lies on, and its plan. */
  const planOf = useCallback(
    (settlement: number): number =>
      atlas.sheetOf[world.society.history.settlements[settlement]!.cell]!,
    [world, atlas],
  );
  const mesh = useMemo(() => meshFromData(world.geography.mesh) as RoundMesh, [world]);
  const home = useMemo(() => homeOf(world, atlas, faces), [world, atlas, faces]);
  const camera = useRef<GlobeCamera | null>(null);
  const viewport = useRef<Viewport | null>(null);

  /** The sheet that is to be seen now. */
  const [open, setOpen] = useState<Layer | null>(null);

  const entry = useMemo(() => {
    if (lit.entry === null) return null;
    const { good } = lit.entry;
    const light = good && lightOnGlobe(world, faces, yearStates, good, year);
    return entryOnGlobe(colouring, state, lit.entry, light);
  }, [world, faces, yearStates, colouring, state, year, lit]);
  const table = useMemo(() => {
    const isLit = entry === null ? undefined : (region: number) => entry.lands.has(region);
    const isLitWay = entry === null ? undefined : (route: number) => entry.routes.has(route);
    const isTrade = view === "trade";
    return {
      regions: provinceColours(coloured, state, isLit),
      ways: isTrade ? wayColours(world, faces.lines, coloured, state, isLitWay) : null,
    };
  }, [world, faces, coloured, state, view, entry]);
  const things = useMemo((): LitOnGlobe[] => {
    const lights = (ref: EntityRef | null, strength: HighlightStrength): LitOnGlobe[] => {
      if (ref === null) return [];
      const here = open && refOnSheet(open.sheet, ref);
      const isOnSheet =
        here !== null &&
        highlightOf(open!.ground.world, open!.ground.overlay, yearStates, here, year).bounds !==
          null;
      return [{ light: lightOnGlobe(world, faces, yearStates, ref, year), strength, isOnSheet }];
    };
    return [
      ...lights(lit.subject, lit.isStory ? "story" : "follow"),
      ...lights(lit.named, "hover"),
    ];
  }, [world, faces, yearStates, year, lit, open]);
  const lights = useMemo(() => ({ things, entry }), [things, entry]);
  const colours = useMemo(
    () => ({
      ...{ regions: table.regions, lands: markedLands(world, things) },
      ...markedWays(table.ways, world.society.history.routes.length, things),
    }),
    [world, table, things],
  );
  const look = useMemo(
    () => ({ kind: view, style, isAlone: only !== null, lit: entry?.colour ?? null }),
    [view, style, only, entry],
  );
  const namesIn = useMemo(
    () => createGlobeNames(world, faces, canvasMeasure(cssVar("--serif", LABEL_FONT_FAMILY))),
    [world, faces],
  );
  const names = useCallback(
    (kmPerPx: number) => namesIn(state, kmPerPx, view, isPlaying),
    [namesIn, state, view, isPlaying],
  );

  // The sheets at hand, each with the layer that draws it. The globe draws them with its frames.
  const [ready, setReady] = useState<readonly OpenSheet[]>([]);
  useEffect(() => {
    shelf.onChange = () => setReady([...shelf.ready()].sort((a, b) => a.plan - b.plan));
    return () => shelf.clear();
  }, [shelf]);
  const waits = useRef<{ for: Wait; since: number }>({ for: null, since: 0 });
  const tellWait = useCallback(
    (next: Wait) => {
      if (next === waits.current.for) return;
      window.clearTimeout(waits.current.since);
      const isSoon = next === "drawing";
      if (!isSoon) onWait(next);
      const since = isSoon ? window.setTimeout(() => onWait(next), PATIENCE_MS) : 0;
      waits.current = { for: next, since };
    },
    [onWait],
  );
  useEffect(() => () => window.clearTimeout(waits.current.since), []);
  const layers = useRef(new Map<number, Layer>());
  const redraw = useRef<() => void>(() => {});
  const seen = useRef(open);
  /** While the globe flies: the sheet it flies to, null for none. */
  const flies = useRef<{ to: number | null } | null>(null);

  /** The cell under the middle of the view, or under the pointer. */
  const last = useRef(-1);
  const cellAt = useCallback(
    (place: Place): number => (last.current = mesh.cellAt(place, last.current)),
    [mesh],
  );
  /** Has the sheet lie open that the view is for, if it is ready, and made ready if it is not. */
  const choose = useCallback(() => {
    const [c, vp, was] = [camera.current, viewport.current, seen.current];
    if (c === null || vp === null) return;
    const opened = was?.number ?? null;
    let wanted = sheetFor(c, vp, radius, atlas.sheetOf[cellAt(c.at)]!, opened);
    if (flies.current !== null && wanted !== flies.current.to) {
      // On its way the globe passes lands that nobody asked for.
      const isThere = opened !== null && opened === flies.current.to;
      wanted = isThere ? opened : sheetFor(c, vp, radius, opened ?? NO_SHEET, opened);
    }
    if (wanted !== null) shelf.want(opened === null ? [wanted] : [wanted, opened]);
    if (wanted === null || layers.current.has(wanted)) tellWait(null);
    else tellWait(shelf.hasFailed(wanted) ? "failed" : "drawing");
    const next = wanted === null ? null : (layers.current.get(wanted) ?? was);
    if (next === was) return;
    seen.current = next;
    setOpen(next);
    onOpen(next?.ground ?? null);
  }, [atlas, radius, shelf, cellAt, onOpen, tellWait]);
  // One that cannot be made is not waited for any longer.
  useEffect(() => {
    choose();
    redraw.current();
  }, [ready, choose]);
  const onLayer = useCallback(
    (number: number, layer: Layer | null) => {
      if (layer === null) layers.current.delete(number);
      else layers.current.set(number, layer);
      if (layer === null && seen.current?.number === number) seen.current = null;
      choose();
    },
    [choose],
  );
  /** What the reader may look at next is made ready while the globe rests. */
  const ahead = useRef(0);
  const lookAhead = useCallback(() => {
    const c = camera.current;
    if (c === null || flies.current !== null) return;
    const nearest = atlas.sheetOf[cellAt(c.at)]!;
    const facing = ({ middle: { x, y, z } }: (typeof atlas.plans)[number]): number =>
      x * c.at.x + y * c.at.y + z * c.at.z;
    const byWay = atlas.plans.map((_, i) => i);
    byWay.sort((a, b) => facing(atlas.plans[b]!) - facing(atlas.plans[a]!));
    if (nearest === NO_SHEET) return shelf.want(byWay.slice(0, 1));
    // The open one stays until the next is there.
    const open = seen.current?.number ?? nearest;
    shelf.want([nearest, open, ...byWay]);
  }, [atlas, shelf, cellAt]);
  useEffect(() => () => window.clearTimeout(ahead.current), []);

  useEffect(() => {
    // The whole hook, and what it needs, is behind the constant, so production builds drop it.
    if (!TEST_HOOK) return;
    const open = (): Layer | null => seen.current;
    return installTestHook(planetTestHook({ world, map, camera, open, applications, plan }));
  }, [world, map, applications, plan]);

  const onCameraChange = useCallback(
    (c: GlobeCamera, vp: Viewport) => {
      camera.current = c;
      viewport.current = vp;
      choose();
      const at = seen.current;
      flat.current = at && {
        ground: at.ground,
        camera: sheetCamera(c, at.plan, radius),
        hasPlanOf: (settlement) => planOf(settlement) === at.number,
      };
      window.clearTimeout(ahead.current);
      ahead.current = window.setTimeout(lookAhead, AHEAD_MS);
      onScale(1 / c.kmPerPx);
      onNorth(isUpright(c) ? 0 : turnedFrom(northOf(c.at), c));
      map.cameraReady();
    },
    [onScale, onNorth, map, choose, lookAhead, flat, radius, planOf],
  );

  /** What is at a place of the unit sphere. */
  const under = useCallback(
    (place: Place): Hover => {
      if (open === null) return { ...NOTHING_UNDER, cell: cellAt(place) };
      const at = onSheet(open.plan, radius, scaled(place, radius));
      return open.under(at, 1 / camera.current!.kmPerPx);
    },
    [open, cellAt, radius],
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
    if (ref !== null) map.pick(ref, scaled(place, radius));
  };

  const goalOf = useMemo(() => {
    const cellsIn = (provinces: readonly number[]): number[] =>
      provinces.flatMap((p) => [...world.provinces.provinces[p]!.cells]);
    const cellsOf = (whole: Whole): readonly number[] => {
      if (!("kind" in whole)) return cellsIn(whole);
      const { year } = map.now.current;
      const { lands, places } = lightOnGlobe(world, faces, map.yearStates, whole, year);
      if (lands.length > 0) return cellsIn(lands.flatMap((land) => land.provinces));
      return places.map((place) => mesh.cellAt(scaled(place, radius)));
    };
    return planetGoals({
      ...{ world, mesh, atlas, cellsOf },
      open: () => seen.current?.number ?? null,
      signOn: (sheet, settlement) => {
        const [x, y] =
          layers.current
            .get(sheet)
            ?.ground.overlay.settlementXY.subarray(2 * settlement, 2 * settlement + 2) ?? [];
        return x === undefined ? null : { x, y: y! };
      },
    });
  }, [world, faces, mesh, atlas, map, radius]);
  const flyTo = useMemo((): GlobeFlight | null => {
    if (flight === null) return null;
    return {
      key: flight.key,
      isAtOnce: "camera" in flight,
      isInVain: () => flies.current?.to != null && shelf.hasFailed(flies.current.to),
      goal(from, vp, steering) {
        const { view, sheet } = goalOf(flight, from, vp, steering, flight.inset());
        flies.current = { to: sheet };
        if (sheet !== null) shelf.want([sheet]);
        return { view, on: sheet === null ? null : atlas.plans[sheet]! };
      },
    };
  }, [flight, goalOf, atlas, shelf]);
  const arrived = (): void => {
    flies.current = null;
    choose();
  };

  return (
    <GlobeView
      {...{ faces, colours, look, names, lights, isPlaying, home, flyTo, onCameraChange, redraw }}
      inset={props.inset}
      sheet={open}
      hidden={props.isCovered}
      {...props.keys}
      onHover={point}
      {...(props.opensPages ? { onPick: pick } : {})}
      onZoomPast={(place, by) => {
        if (open === null) return;
        const { x, y } = onSheet(open.plan, radius, scaled(place, radius));
        plan.zoomPast(x, y, by);
      }}
      onLanded={() => {
        arrived();
        props.onLanded();
      }}
      onTakenOver={(wasFlying) => {
        arrived();
        props.onTakenOver(wasFlying);
      }}
      onDrawn={() => props.onDrawn(state.year)}
    >
      <div className="sheets">
        {ready.map((one) => (
          <SheetLayer
            key={one.plan}
            open={one}
            plan={atlas.plans[one.plan]!}
            stage={props}
            isOpen={open?.number === one.plan}
            redraw={redraw}
            onLayer={onLayer}
          />
        ))}
      </div>
    </GlobeView>
  );
}

const scaled = ({ x, y, z }: Place, k: number): Place => ({ x: x * k, y: y * k, z: z * k });
