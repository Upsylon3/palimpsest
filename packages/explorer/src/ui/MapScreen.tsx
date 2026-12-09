import { GENERATOR_VERSION, meshFromData, stateAt, type World } from "@palimpsest/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPaperPattern } from "../map/atlas/paper.js";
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
  const latest = useRef({ year, drawOverlay });
  latest.current = { year, drawOverlay };
  useEffect(
    () =>
      installTestHook({
        years,
        year: () => latest.current.year,
        setYear: (y) => setYear(Math.min(years, Math.max(0, Math.round(y)))),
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
    [years],
  );

  // Only the scale and the hovered cell are state, so panning alone re-renders nothing here.
  const [scale, setScale] = useState<number | null>(null);
  const [cell, setCell] = useState(-1);
  const onCameraChange = useCallback((c: Camera) => setScale(c.scale), []);
  const onHover = useCallback(
    (x: number, y: number) => setCell(Number.isNaN(x) ? -1 : mesh.cellAt(x, y)),
    [mesh],
  );

  const bar = scale === null ? null : scaleBar(scale);
  const figures = cellFigures(world.geography, cell);

  return (
    <main className="map-screen">
      <MapView
        world={size}
        drawTile={drawTile}
        drawOverlay={drawOverlay}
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
