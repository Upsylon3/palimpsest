import type { EntityRef, Sheet, SheetPlan } from "@palimpsest/core";
import { useEffect, useMemo, useRef } from "react";
import type { Point } from "../map/camera.js";
import { followSize } from "../map/follow-size.js";
import { createMapPainter } from "../map/map-painter.js";
import type { SheetOver } from "../sheets/passage.js";
import type { OpenSheet } from "../sheets/sheet-client.js";
import type { Hover } from "./map-info.js";
import type { Ground, StageProps } from "./stage.js";
import { useFlatMap } from "./use-flat-map.js";

/** A sheet that lies ready on the globe. */
export interface Layer extends SheetOver {
  /** Its number in `Atlas.plans`. */
  number: number;
  sheet: Sheet;
  ground: Ground;
  /** What is at a point of it, km, for a reader so close. The cell is one of the planet. */
  under(at: Point, scale: number): Hover;
}

interface Props {
  open: OpenSheet;
  plan: SheetPlan;
  stage: StageProps;
  /** Whether it is the one in view: the signs that stand out are places of that one. */
  isOpen: boolean;
  /** Asks the globe, which draws the sheet, for its next frame. */
  redraw: { readonly current: () => void };
  /** It can lie on the globe from now on, or (null) not any more. */
  onLayer: (number: number, layer: Layer | null) => void;
}

/**
 * What a thing of the planet is called on a sheet, which numbers its lands and waters anew. Null
 * where the sheet does not have it.
 */
export function refOnSheet({ planetIds }: Pick<Sheet, "planetIds">, ref: EntityRef | null) {
  if (ref === null || !(ref.kind in planetIds)) return ref;
  const id = planetIds[ref.kind as keyof typeof planetIds].indexOf(ref.id);
  return id < 0 ? null : { ...ref, id };
}

/** The map of a sheet. The globe under it says where it lies and draws it with each of its frames. */
export function SheetLayer({ open, plan, stage, isOpen, redraw, onLayer }: Props) {
  const { sheet } = open;
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const names = useRef<HTMLCanvasElement>(null);
  const ground = useMemo(
    (): Ground => ({
      world: sheet.world,
      ...{ overlay: open.overlay, tiles: open.tiles, scene: open.scene },
    }),
    [open, sheet],
  );
  const { lit } = stage;
  const litHere = useMemo(
    () => ({
      ...lit,
      subject: refOnSheet(sheet, lit.subject),
      named: refOnSheet(sheet, lit.named),
      sign: isOpen ? lit.sign : null,
    }),
    [lit, sheet, isOpen],
  );
  const map = useFlatMap(ground, { ...stage, lit: litHere });
  const now = useRef(map);
  now.current = map;

  useEffect(() => {
    const { size } = now.current;
    const lies = box.current!;
    const again = (): void => redraw.current();
    const painter = createMapPainter(canvas.current!, names.current, size, null, again);
    if (painter === null) return;
    let isGone = false;
    /** Its names are placed in a frame of their own, once its first tiles are there. */
    let hasNames = false;
    const stopSizing = followSize([canvas.current!, names.current!], again);
    onLayer(open.plan, {
      ...{ number: open.plan, plan, sheet, ground },
      draw(camera, vp, { strength, turn, level }) {
        if (isGone) return { pending: false, whole: true };
        lies.style.visibility = strength === 0 ? "hidden" : "visible";
        lies.style.opacity = `${strength}`;
        lies.style.transform = turn === 0 ? "" : `rotate(${turn}rad)`;
        lies.style.zIndex = `${level}`;
        const { labels, ...bare } = now.current.layers;
        const drawn = painter.draw(camera, vp, hasNames ? { ...bare, labels } : bare);
        if (hasNames || !drawn.whole) return drawn;
        hasNames = true;
        return { pending: true, whole: false };
      },
      hide: () => {
        lies.style.visibility = "hidden";
      },
      under(at, scale) {
        const hover = now.current.under(at, scale);
        return { ...hover, cell: sheet.cellOf[hover.cell] ?? -1 };
      },
    });
    return () => {
      isGone = true;
      stopSizing();
      painter.dispose();
      onLayer(open.plan, null);
    };
  }, [open, plan]);

  // Another year or view is seen with the next frame.
  const { drawTile, look, drawOverlay, labels, labelInRealm, drawHighlights } = map.layers;
  const { labelExclusions, controlsKey } = stage;
  useEffect(
    () => redraw.current(),
    [
      drawTile,
      look,
      drawOverlay,
      labels,
      labelInRealm,
      drawHighlights,
      labelExclusions,
      controlsKey,
    ],
  );

  return (
    <div ref={box} className="sheet-layer" style={{ visibility: "hidden" }}>
      <canvas ref={canvas} />
      <canvas ref={names} />
    </div>
  );
}
