import {
  GENERATOR_VERSION,
  displayName,
  meshFromData,
  stateAt,
  type World,
} from "@palimpsest/core";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPaperPattern } from "../map/atlas/paper.js";
import { createYearStates } from "../state/year-state.js";
import { labelStep, placeAt } from "../map/labels/at.js";
import { canvasMeasure, LABEL_FONT_FAMILY } from "../map/labels/draw-labels.js";
import type { PlacedLabel } from "../map/labels/place.js";
import { renderTile } from "../map/atlas/render-tile.js";
import type { AtlasScene } from "../map/atlas/scene.js";
import { worldToScreen, type Camera } from "../map/camera.js";
import type { OverlayScene } from "../map/overlay/overlay-scene.js";
import { TINTS, renderOverlayTile, symbolsFor } from "../map/overlay/render-overlay.js";
import { MapView } from "../map/MapView.js";
import { baseScale, tileLevel, tileSizeKm, type TileKey } from "../map/tiles.js";
import { installTestHook } from "../test-hook.js";
import { Compass } from "./Compass.js";
import { Timeline } from "./Timeline.js";
import { HOVER_ROWS_MAX, cellFigures, hoverRows, scaleBar, settlementNear } from "./map-info.js";

/** Draws one overlay tile into a scratch canvas, to the last pixel, and returns how long it took, ms. */
function timeTile(draw: (ctx: CanvasRenderingContext2D, key: TileKey) => boolean, key: TileKey) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const t0 = performance.now();
  draw(ctx, key);
  // Reading a pixel back makes the browser finish the drawing, so the time is the real one.
  ctx.getImageData(0, 0, 1, 1);
  return performance.now() - t0;
}

/** The keys of every tile of the level the whole map fits at in this window. */
function fitTiles(size: { width: number; height: number }): TileKey[] {
  const box = document.querySelector(".map-canvas")!;
  const dpr = window.devicePixelRatio || 1;
  const fit = Math.min(box.clientWidth / size.width, box.clientHeight / size.height);
  const z = tileLevel(fit, dpr, size);
  const n = 2 ** z;
  const km = tileSizeKm(z, size);
  const keys: TileKey[] = [];
  for (let ty = 0; ty < Math.min(n, Math.ceil(size.height / km)); ty++) {
    for (let tx = 0; tx < Math.min(n, Math.ceil(size.width / km)); tx++) keys.push({ z, tx, ty });
  }
  return keys;
}

const TINT_RGB = TINTS.map((t) => t.match(/\d+/g)!.map(Number));

/**
 * How many pixels of one overlay tile are a realm's tint: not transparent enough to be an ink
 * line's soft edge, and the colour of one of the palette's tints (ink, and the paper inside a
 * town's ring, are not).
 */
function countTintPixels(
  draw: (ctx: CanvasRenderingContext2D, key: TileKey) => boolean,
  key: TileKey,
) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  draw(ctx, key);
  const { data } = ctx.getImageData(0, 0, 256, 256);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 40) continue;
    if (
      TINT_RGB.some(
        (c) =>
          Math.abs(c[0]! - data[i]!) < 14 &&
          Math.abs(c[1]! - data[i + 1]!) < 14 &&
          Math.abs(c[2]! - data[i + 2]!) < 14,
      )
    )
      n++;
  }
  return n;
}

/** The most (year, level, dpr) placements kept; a timeline drag asks for many years. */
const PLACEMENTS_KEPT = 48;
/** Air kept round a control, CSS px. */
const CONTROL_AIR = 6;

/**
 * Where the controls are, in CSS px of the map canvas: the buttons, the timeline (with the seed
 * chip), the compass and the scale bar, each measured from the DOM. The info panel comes and goes
 * with the hover, so its corner is reserved from the start through `.hover-sizer`, a hidden panel
 * of the same width and as many rows as the panel can have, which never changes size with the
 * content: no name is drawn there and then vanishes on the first hover.
 */
function controlRects(screen: HTMLElement): DOMRectReadOnly[] {
  const canvas = screen.querySelector(".map-canvas");
  if (!canvas) return [];
  const origin = canvas.getBoundingClientRect();
  const rects: DOMRectReadOnly[] = [];
  const selectors =
    ":scope > button, .zoom-controls, .scale-bar, .bottom-bar, .compass, .hover-sizer";
  for (const el of screen.querySelectorAll(selectors)) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    rects.push(
      new DOMRect(
        r.left - origin.left - CONTROL_AIR,
        r.top - origin.top - CONTROL_AIR,
        r.width + 2 * CONTROL_AIR,
        r.height + 2 * CONTROL_AIR,
      ),
    );
  }
  return rects;
}

interface Props {
  world: World;
  scene: AtlasScene;
  overlay: OverlayScene;
  onNewWorld: () => void;
}

/** The finished world: the atlas map with a scale bar, a compass, a hover panel and New world. */
export function MapScreen({ world, scene, overlay, onNewWorld }: Props) {
  const mesh = useMemo(() => meshFromData(world.geography.mesh), [world]);
  const size = useMemo(() => ({ width: mesh.width, height: mesh.height }), [mesh]);
  const drawTile = useMemo(() => {
    const paper = createPaperPattern(document.createElement("canvas").getContext("2d")!);
    return (ctx: CanvasRenderingContext2D, key: TileKey): void =>
      renderTile(ctx, scene, world, key, paper);
  }, [scene, world]);

  // The year the political layer shows: the present until a timeline (or a test) says otherwise.
  const years = world.society.history.years;
  const [year, setYear] = useState(years);
  // A year's state is built once and kept (the 8 latest years), so stepping back and forth, and a
  // drag that revisits a year, cost nothing; the overlay and label caches are keyed by the object.
  const yearStates = useMemo(() => createYearStates(world), [world]);
  const state = useMemo(() => yearStates(year), [yearStates, year]);
  const drawOverlay = useMemo(
    () =>
      (ctx: CanvasRenderingContext2D, key: TileKey): boolean =>
        renderOverlayTile(ctx, overlay, world, state, key),
    [overlay, world, state],
  );

  // The names: placed per (year, level, dpr) the first time they are wanted, then kept.
  const measure = useMemo(() => {
    const family = getComputedStyle(document.documentElement).getPropertyValue("--serif").trim();
    return canvasMeasure(family || LABEL_FONT_FAMILY);
  }, []);
  const placements = useRef(new Map<string, PlacedLabel[]>());
  useEffect(() => placements.current.clear(), [world, overlay]);
  const labels = useMemo(
    () =>
      (level: number, dpr: number, scale: number): PlacedLabel[] => {
        const { step } = labelStep(scale);
        const key = `${state.year}/${level}/${dpr}/${step}`;
        const kept = placements.current.get(key);
        if (kept !== undefined) return kept;
        const placed = placeAt(world, overlay, state, level, dpr, scale, measure);
        placements.current.set(key, placed);
        if (placements.current.size > PLACEMENTS_KEPT) {
          placements.current.delete(placements.current.keys().next().value!);
        }
        return placed;
      },
    [world, overlay, state, size, measure],
  );
  // The controls' rectangles are measured once and kept until the layout may have changed: after
  // a render (a panel appears, the scale bar changes) and when the screen is resized.
  const screen = useRef<HTMLElement>(null);
  const controls = useRef<DOMRectReadOnly[] | null>(null);
  const labelExclusions = useCallback(() => {
    if (controls.current === null && screen.current)
      controls.current = controlRects(screen.current);
    return controls.current ?? [];
  }, []);
  useLayoutEffect(() => {
    controls.current = null;
  });
  useEffect(() => {
    const el = screen.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      controls.current = null;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const scaleNow = useRef<number | null>(null);
  const cameraNow = useRef<Camera | null>(null);
  const latest = useRef({ year, drawOverlay, labels, state });
  latest.current = { year, drawOverlay, labels, state };
  useEffect(
    () =>
      installTestHook({
        years,
        year: () => latest.current.year,
        setYear: (y) => setYear(Math.min(years, Math.max(0, Math.round(y)))),
        placedLabels: () => {
          const dpr = window.devicePixelRatio || 1;
          const level = tileLevel(scaleNow.current ?? 0, dpr, size);
          const names = latest.current.labels(level, dpr, scaleNow.current ?? 1);
          return names.map((p) => ({ kind: p.kind, text: p.text }));
        },
        timeLabelPlacement: (warm) => {
          const dpr = window.devicePixelRatio || 1;
          const at = scaleNow.current ?? 1;
          const level = tileLevel(at, dpr, size);
          // Everything the placement of a (year, level) needs: a fresh year's state, the
          // candidates and the placement, with the real text widths (a cold cache unless `warm`).
          const text = warm
            ? measure
            : canvasMeasure(
                getComputedStyle(document.documentElement).getPropertyValue("--serif").trim() ||
                  LABEL_FONT_FAMILY,
              );
          const t0 = performance.now();
          const fresh = stateAt(world.society.history, latest.current.year);
          const placed = placeAt(world, overlay, fresh, level, dpr, at, text);
          return { ms: performance.now() - t0, placed: placed.length };
        },
        realmNames: () => {
          const { state: now } = latest.current;
          const names: string[] = [];
          now.realmAlive.forEach((alive, id) => {
            if (alive === 1) names.push(displayName(world, { kind: "realm", id }, now.year));
          });
          return names;
        },
        timeOverlayTile: (z, tx, ty) => timeTile(latest.current.drawOverlay, { z, tx, ty }),
        timeFitOverlayTiles: () =>
          fitTiles(size).map((key) => timeTile(latest.current.drawOverlay, key)),
        yearStateStats: () => ({ ...yearStates.stats }),
        tintPixels: () => {
          const draw = latest.current.drawOverlay;
          return fitTiles(size).reduce((sum, key) => sum + countTintPixels(draw, key), 0);
        },
        drawnSettlements: () => {
          const camera = cameraNow.current;
          const box = document.querySelector(".map-canvas");
          if (!camera || !box) return [];
          const dpr = window.devicePixelRatio || 1;
          const vp = { widthCss: box.clientWidth, heightCss: box.clientHeight, dpr };
          const level = tileLevel(camera.scale, dpr, size);
          const { state: now } = latest.current;
          const symbols = symbolsFor(overlay, world, now, level, baseScale(size) * 2 ** level);
          const shown: { name: string; role: string; x: number; y: number }[] = [];
          for (const sym of symbols) {
            const { sx, sy } = worldToScreen(camera, vp, sym.x, sym.y);
            if (sx < 0 || sy < 0 || sx > vp.widthCss || sy > vp.heightCss) continue;
            const name = displayName(world, { kind: "settlement", id: sym.id }, now.year);
            shown.push({
              name: sym.kind === "ruin" ? `Ruins of ${name}` : name,
              role: sym.kind === "ruin" ? "Ruins" : sym.kind[0]!.toUpperCase() + sym.kind.slice(1),
              x: sx,
              y: sy,
            });
          }
          return shown;
        },
      }),
    [years, world, overlay, size, measure, yearStates],
  );

  // Only the scale and the hovered cell are state, so panning alone re-renders nothing here.
  const [scale, setScale] = useState<number | null>(null);
  const onCameraChange = useCallback((c: Camera) => {
    scaleNow.current = c.scale;
    cameraNow.current = c;
    setScale(c.scale);
  }, []);

  // What is under the pointer: the cell, and the settlement whose drawn symbol is within reach.
  // Both are re-read when the pointer moves, the camera moves under it or the year changes, and
  // the state only changes when one of them does.
  const pointerKm = useRef<{ x: number; y: number } | null>(null);
  const [hover, setHover] = useState({ cell: -1, settlement: -1 });
  const readHover = useCallback(() => {
    const p = pointerKm.current;
    const at = scaleNow.current;
    const next = { cell: -1, settlement: -1 };
    if (p !== null) {
      next.cell = mesh.cellAt(p.x, p.y);
      if (at !== null) {
        const level = tileLevel(at, window.devicePixelRatio || 1, size);
        next.settlement = settlementNear(world, overlay, latest.current.state, level, at, p.x, p.y);
      }
    }
    setHover((was) => (was.cell === next.cell && was.settlement === next.settlement ? was : next));
  }, [mesh, world, overlay, size]);
  const onHover = useCallback(
    (x: number, y: number) => {
      pointerKm.current = Number.isNaN(x) ? null : { x, y };
      readHover();
    },
    [readHover],
  );
  useEffect(readHover, [state, readHover]);

  const bar = scale === null ? null : scaleBar(scale);
  const figures = cellFigures(world.geography, hover.cell);
  const rows =
    figures === null
      ? []
      : [...figures.rows, ...hoverRows(world, state, hover.cell, hover.settlement)];

  return (
    <main className="map-screen" ref={screen}>
      <MapView
        world={size}
        drawTile={drawTile}
        drawOverlay={drawOverlay}
        labels={labels}
        labelExclusions={labelExclusions}
        onHover={onHover}
        onCameraChange={onCameraChange}
      />
      <button type="button" className="quiet" onClick={onNewWorld}>
        New world
      </button>
      <div className="hover-panel hover-sizer" aria-hidden="true">
        <p className="hover-title">&nbsp;</p>
        <dl>
          {Array.from({ length: HOVER_ROWS_MAX }, (_, i) => (
            <div key={i}>
              <dt>&nbsp;</dt>
            </div>
          ))}
        </dl>
      </div>
      {figures !== null && (
        <div className="hover-panel" role="group" aria-label="Cell details">
          <p className="hover-title">{figures.title}</p>
          <dl>
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd title={value}>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {bar !== null && (
        <div className="scale-bar" role="group" aria-label="Scale">
          <span className="scale-label">{bar.label}</span>
          <span className="scale-line" style={{ width: `${bar.px}px` }} aria-hidden="true" />
        </div>
      )}
      <div className="bottom-bar">
        <Timeline
          years={years}
          year={year}
          onYear={(y) => setYear(Math.min(years, Math.max(0, y)))}
        />
        <p className="seed-chip">
          Seed "{world.settings.seed}" · {world.settings.size} · v{GENERATOR_VERSION}
        </p>
      </div>
      <Compass />
    </main>
  );
}
