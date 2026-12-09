import {
  GENERATOR_VERSION,
  displayName,
  meshFromData,
  stateAt,
  type World,
} from "@palimpsest/core";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPaperPattern } from "../map/atlas/paper.js";
import { labelStep, placeAt } from "../map/labels/at.js";
import { canvasMeasure, LABEL_FONT_FAMILY } from "../map/labels/draw-labels.js";
import type { PlacedLabel } from "../map/labels/place.js";
import { renderTile } from "../map/atlas/render-tile.js";
import type { AtlasScene } from "../map/atlas/scene.js";
import type { Camera } from "../map/camera.js";
import type { OverlayScene } from "../map/overlay/overlay-scene.js";
import { renderOverlayTile } from "../map/overlay/render-overlay.js";
import { MapView } from "../map/MapView.js";
import { tileLevel, tileSizeKm, type TileKey } from "../map/tiles.js";
import { installTestHook } from "../test-hook.js";
import { Compass } from "./Compass.js";
import { cellFigures, scaleBar } from "./map-info.js";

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

/** The most (year, level, dpr) placements kept; a timeline drag asks for many years. */
const PLACEMENTS_KEPT = 48;
/** Air kept round a control, CSS px. */
const CONTROL_AIR = 6;

/** The info panel's largest size seen, and where it sits (CSS px from the map's top and right). */
interface PanelMemory {
  width: number;
  height: number;
  right: number;
  top: number;
}

/**
 * Where the controls are, in CSS px of the map canvas: the buttons, the info panel, the compass,
 * the scale bar and the seed chip, each measured from the DOM. The info panel comes and goes with
 * the hover, so once it has been seen its largest size is kept free (in the same corner), and no
 * name flickers in and out as the pointer moves.
 */
function controlRects(
  screen: HTMLElement,
  memory: { current: PanelMemory | null },
): DOMRectReadOnly[] {
  const canvas = screen.querySelector(".map-canvas");
  if (!canvas) return [];
  const origin = canvas.getBoundingClientRect();
  const rects: DOMRectReadOnly[] = [];
  const add = (left: number, top: number, right: number, bottom: number): void => {
    rects.push(
      new DOMRect(
        left - CONTROL_AIR,
        top - CONTROL_AIR,
        right - left + 2 * CONTROL_AIR,
        bottom - top + 2 * CONTROL_AIR,
      ),
    );
  };
  const selectors = ":scope > button, .zoom-controls, .scale-bar, .seed-chip, .compass";
  for (const el of screen.querySelectorAll(selectors)) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    add(r.left - origin.left, r.top - origin.top, r.right - origin.left, r.bottom - origin.top);
  }
  const panel = screen.querySelector(".hover-panel")?.getBoundingClientRect();
  if (panel && panel.width > 0) {
    const seen = memory.current;
    memory.current = {
      width: Math.max(seen?.width ?? 0, panel.width),
      height: Math.max(seen?.height ?? 0, panel.height),
      right: origin.right - panel.right,
      top: panel.top - origin.top,
    };
  }
  const m = memory.current;
  if (m) add(origin.width - m.right - m.width, m.top, origin.width - m.right, m.top + m.height);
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
  const state = useMemo(() => stateAt(world.society.history, year), [world, year]);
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
  const panelMemory = useRef<PanelMemory | null>(null);
  const labelExclusions = useCallback(() => {
    if (controls.current === null && screen.current) {
      controls.current = controlRects(screen.current, panelMemory);
    }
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
        timeFitOverlayTiles: () => {
          const box = document.querySelector(".map-canvas")!;
          const dpr = window.devicePixelRatio || 1;
          const fit = Math.min(box.clientWidth / size.width, box.clientHeight / size.height);
          const z = tileLevel(fit, dpr, size);
          const n = 2 ** z;
          const km = tileSizeKm(z, size);
          const times: number[] = [];
          for (let ty = 0; ty < Math.min(n, Math.ceil(size.height / km)); ty++) {
            for (let tx = 0; tx < Math.min(n, Math.ceil(size.width / km)); tx++) {
              times.push(timeTile(latest.current.drawOverlay, { z, tx, ty }));
            }
          }
          return times;
        },
      }),
    [years, world, overlay, size, measure],
  );

  // Only the scale and the hovered cell are state, so panning alone re-renders nothing here.
  const [scale, setScale] = useState<number | null>(null);
  const [cell, setCell] = useState(-1);
  const onCameraChange = useCallback((c: Camera) => {
    scaleNow.current = c.scale;
    setScale(c.scale);
  }, []);
  const onHover = useCallback(
    (x: number, y: number) => setCell(Number.isNaN(x) ? -1 : mesh.cellAt(x, y)),
    [mesh],
  );

  const bar = scale === null ? null : scaleBar(scale);
  const figures = cellFigures(world.geography, cell);

  return (
    <main className="map-screen" ref={screen}>
      <MapView
        world={size}
        drawTile={drawTile}
        drawOverlay={drawOverlay}
        labels={labels}
        labelExclusions={labelExclusions}
        labelRedrawKey={`${figures?.title}/${figures?.rows.length}`}
        onHover={onHover}
        onCameraChange={onCameraChange}
      />
      <button type="button" className="quiet" onClick={onNewWorld}>
        New world
      </button>
      {figures !== null && (
        <div className="hover-panel" role="group" aria-label="Cell details">
          <p className="hover-title">{figures.title}</p>
          <dl>
            {figures.rows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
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
      <p className="seed-chip">
        Seed "{world.settings.seed}" · {world.settings.size} · v{GENERATOR_VERSION}
      </p>
      <Compass />
    </main>
  );
}
