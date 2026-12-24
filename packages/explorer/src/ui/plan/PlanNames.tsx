import type { PlanPlace } from "@palimpsest/core";
import {
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  type Ref,
} from "react";
import { worldToScreen, type Camera, type Viewport } from "../../map/camera.js";

/** From which scale on, CSS px per metre, the names of each rank show. */
const SHOWS_FROM = [0, 0.12, 0.35, 0.7, 1.6];
/** How far above a thing its name stands, and the air between two names, CSS px. */
const ABOVE = 15;
const AIR = 3;
/** What lies over the plan. No name shows under it. */
const PANELS =
  ".map-top > *, .zoom-controls, .plan-card, .page-panel, .scale-bar, .timeline, .seed-row";

export interface NamesHandle {
  /** Moves the names along with the plan, and shows those that find room. */
  follow(camera: Camera, vp: Viewport): void;
  /** The place whose name is at a point of the view, CSS px. */
  nameAt(x: number, y: number): PlanPlace | null;
}

interface Props {
  /** The places of the year shown. */
  places: readonly PlanPlace[];
  chosen: PlanPlace | null;
  onChoose: (place: PlanPlace) => void;
  handle: Ref<NamesHandle>;
}

interface Box {
  /** The place whose name it is; null for a panel. */
  place: PlanPlace | null;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The names on a plan, each a button that says what the record knows of the place. The pointer goes
 * through them to the plan, which can be dragged by its names too, and which finds out itself what
 * was meant; the keyboard reaches them one by one.
 */
export function PlanNames({ places, chosen, onChoose, handle }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const seen = useRef<{ camera: Camera; vp: Viewport } | null>(null);
  const shown = useRef<Box[]>([]);
  /** Width and height of each name, measured together: a name never changes. */
  const sizes = useRef<[number, number][]>([]);
  const named = useMemo(() => {
    const others = places.filter((p) => p !== chosen).sort((a, b) => a.rank - b.rank);
    return chosen === null ? others : [chosen, ...others];
  }, [places, chosen]);

  const lay = useCallback(() => {
    if (seen.current === null || list.current === null) return;
    const { camera, vp } = seen.current;
    const origin = list.current.getBoundingClientRect();
    const boxes: Box[] = [];
    for (const panel of list.current.closest(".map-screen")?.querySelectorAll(PANELS) ?? []) {
      const { left, top, right, bottom } = panel.getBoundingClientRect();
      const [x, y] = [origin.left, origin.top];
      if (right > left)
        boxes.push({
          place: null,
          left: left - x,
          top: top - y,
          right: right - x,
          bottom: bottom - y,
        });
    }
    named.forEach((place, i) => {
      const button = list.current!.children[i] as HTMLElement;
      const { sx, sy } = worldToScreen(camera, vp, place.at[0], place.at[1]);
      const [width, height] = sizes.current[i]!;
      const left = Math.round(sx - width / 2);
      const top = Math.round(sy - height / 2 - (place.isGround ? 0 : ABOVE));
      const box = { place, left, top, right: left + width, bottom: top + height };
      const isShown =
        (place === chosen || camera.scale >= SHOWS_FROM[place.rank]!) &&
        box.right > 0 &&
        box.bottom > 0 &&
        left < vp.widthCss &&
        top < vp.heightCss &&
        !boxes.some(
          (b) =>
            b.left < box.right + AIR &&
            b.right > left - AIR &&
            b.top < box.bottom + AIR &&
            b.bottom > top - AIR,
        );
      button.style.visibility = isShown ? "" : "hidden";
      if (!isShown) return;
      button.style.transform = `translate(${left}px, ${top}px)`;
      boxes.push(box);
    });
    shown.current = boxes;
    if (ring.current !== null && chosen !== null) {
      const { sx, sy } = worldToScreen(camera, vp, chosen.at[0], chosen.at[1]);
      ring.current.style.transform = `translate(${sx}px, ${sy}px)`;
    }
  }, [named, chosen]);
  useLayoutEffect(() => {
    const buttons = [...list.current!.children] as HTMLElement[];
    sizes.current = buttons.map((b) => [b.offsetWidth, b.offsetHeight]);
  }, [named]);
  // Each time, as a panel may have come or gone.
  useLayoutEffect(lay);
  useImperativeHandle(
    handle,
    () => ({
      follow: (camera, vp) => {
        seen.current = { camera, vp };
        lay();
      },
      nameAt: (x, y) =>
        shown.current.find((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom)
          ?.place ?? null,
    }),
    [lay],
  );

  return (
    <div className="plan-names">
      <div ref={list} role="group" aria-label="Places on the plan">
        {named.map((place) => (
          <button
            key={`${place.label} ${place.at[0]} ${place.at[1]} ${place.from}`}
            type="button"
            className={`plan-name rank-${place.rank}`}
            aria-pressed={place === chosen}
            onClick={() => onChoose(place)}
          >
            {place.label}
          </button>
        ))}
      </div>
      {chosen !== null && chosen.line === null && !chosen.isGround && (
        <span ref={ring} className="plan-ring" aria-hidden="true" />
      )}
    </div>
  );
}
