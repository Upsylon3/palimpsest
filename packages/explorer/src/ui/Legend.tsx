import type { EntityRef } from "@palimpsest/core";
import {
  useEffect,
  useId,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import type { Legend as LegendData, LegendEntry } from "../map/overlay/legend.js";
import { LEGEND_MAX } from "../map/overlay/tints.js";
import { useReader } from "./reader.js";
import { refKey } from "./refs.js";
import { linkHandlers } from "./Sentence.js";

/** What the reader points at in the legend: an entry, or one good of a kind. */
export interface Pointed {
  /** The entry's id and colour. */
  id: number;
  colour: string;
  good: EntityRef | null;
}

interface Props {
  title: string;
  legend: LegendData;
  /** The entry that alone has its colour on the map, or null. */
  only: number | null;
  /** The entry of the land under the pointer on the map, or null. */
  under: number | null;
  /** Whether the entries are lines on the map (routes) and not land. */
  areLines: boolean;
  /** The colour that an entry's has on the map. */
  shown: (colour: string) => string;
  isOpen: boolean;
  onOpen: (isOpen: boolean) => void;
  onPoint: (at: Pointed | null) => void;
  onOnly: (entry: number | null) => void;
  /** What the view can go by, between the heading and the entries. */
  children?: ReactNode;
}

/** Whether two are the same: the pointer goes on moving within what it points at. */
export const samePointed = (a: Pointed | null, b: Pointed | null): boolean =>
  a?.id === b?.id && a?.colour === b?.colour && refKey(a?.good ?? null) === refKey(b?.good ?? null);

/** Up, Down, Home and End move between the entries of a list, which is one stop for Tab. */
export function moveInList(e: KeyboardEvent<HTMLElement>): void {
  const entries = [...e.currentTarget.querySelectorAll<HTMLElement>("button.legend-entry")];
  const at = entries.findIndex((el) => el.closest("li")!.contains(document.activeElement));
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: entries.length - 1 }[e.key];
  if (at < 0 || to === undefined) return;
  e.preventDefault();
  entries[to]?.focus();
}

/**
 * What the colours of the map view mean in the viewed year, under the view button. It is a tool as
 * well: pointing at an entry (or moving the focus to it) lights up on the map what comes under it,
 * and a click leaves only that in colour, until the next click on it, "Show all" or Escape. An
 * arrow beside an entry that names something opens its page; a kind of goods has the names of its
 * goods there instead. The first LEGEND_MAX entries are listed until the reader asks for the rest.
 * Folded, it keeps its heading, and the entry that is alone in colour. `children` is a switch of the
 * view's own.
 */
export function Legend({
  title,
  legend: { entries, note, foot },
  only,
  isOpen,
  onOpen,
  onOnly,
  children,
  ...rest
}: Props) {
  const id = useId();
  const { onPoint } = rest;
  useEffect(() => () => onPoint(null), [onPoint]);
  const [isWhole, setWhole] = useState(false);
  const [last, setLast] = useState<number | null>(null);
  const first = isWhole ? entries : entries.slice(0, LEGEND_MAX);
  const chosen = entries.find((e) => e.id === only);
  const listed = !isOpen
    ? entries.filter((e) => e === chosen)
    : chosen === undefined || first.includes(chosen)
      ? first
      : [...first, chosen];
  const more = entries.length - listed.length;
  // Tab stops at one entry: the one the keyboard was on last, else the chosen one, else the first.
  const stop = (listed.find((e) => e.id === last) ?? chosen ?? listed[0])?.id;
  return (
    <div
      className={isOpen ? "map-legend is-open" : "map-legend"}
      role="group"
      aria-label={`Legend: ${title}`}
      data-cards="beside"
    >
      <div className="legend-head">
        <button
          type="button"
          className="legend-title"
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={() => onOpen(!isOpen)}
        >
          {title} <span aria-hidden="true">{isOpen ? "▴" : "▾"}</span>
        </button>
        {only !== null && (
          <button type="button" className="legend-all" onClick={() => onOnly(null)}>
            Show all
          </button>
        )}
      </div>
      <div id={id}>
        {isOpen && children}
        {isOpen && note !== null && <p className="legend-note">{note}</p>}
        {listed.length > 0 && (
          <ul className={only === null ? "" : "has-only"} onKeyDown={moveInList}>
            {listed.map((entry) => (
              <Row
                key={entry.id}
                {...rest}
                entry={entry}
                isOnly={entry.id === only}
                isStop={entry.id === stop}
                onClick={() => onOnly(entry.id === only ? null : entry.id)}
                onFocus={() => setLast(entry.id)}
              />
            ))}
          </ul>
        )}
        {isOpen && (more > 0 || isWhole) && (
          <button
            type="button"
            className="legend-more"
            aria-expanded={isWhole}
            onClick={() => setWhole(!isWhole)}
          >
            {isWhole ? "Fewer" : `${more} more`}
          </button>
        )}
        {isOpen && foot !== null && <p className="legend-foot">{foot}</p>}
      </div>
    </div>
  );
}

function Row({
  entry,
  isOnly,
  isStop,
  under,
  areLines,
  shown,
  onClick,
  onFocus,
  onPoint,
}: Pick<Props, "under" | "areLines" | "shown" | "onPoint"> & {
  entry: LegendEntry;
  isOnly: boolean;
  isStop: boolean;
  onClick: () => void;
  onFocus: () => void;
}) {
  const reader = useReader();
  const { id, colour, text, aside, ref, goods = [] } = entry;
  const tabIndex = isStop ? 0 : -1;
  const point = (good: EntityRef | null): void => onPoint({ id, colour, good });
  /** The light of the map, for as long as the pointer or the keyboard is on something of the row. */
  const lights = (good: EntityRef | null) => ({
    // A finger does not rest on an entry: it lights nothing on its way to a tap. Nor does an entry
    // that comes to lie under the pointer, as when the list of views closes: the pointer has to move.
    onPointerMove: (e: PointerEvent) => e.pointerType !== "touch" && point(good),
    onFocus: (e: FocusEvent) => e.currentTarget.matches(":focus-visible") && point(good),
    onBlur: () => onPoint(null),
  });
  /** The same, with the card of what it names. */
  const names = (of: EntityRef, good: EntityRef | null) => {
    const { onPointerEnter, onPointerLeave, onFocus, onBlur } = linkHandlers(reader, of);
    const light = lights(good);
    return {
      ...light,
      onPointerEnter,
      onPointerLeave,
      onFocus: (e: FocusEvent) => (onFocus(e), light.onFocus(e)),
      onBlur: () => (onBlur(), light.onBlur()),
    };
  };
  const open = (of: EntityRef) => (e: { preventDefault(): void }) => {
    e.preventDefault();
    reader.open(of);
  };
  return (
    <li
      className={id === under ? "legend-row is-under" : "legend-row"}
      onFocus={onFocus}
      onPointerLeave={() => onPoint(null)}
    >
      <button
        type="button"
        className="legend-entry"
        tabIndex={tabIndex}
        aria-pressed={isOnly}
        onClick={onClick}
        {...(ref === null ? lights(null) : names(ref, null))}
      >
        <span
          className={areLines ? "swatch is-line" : "swatch"}
          aria-hidden="true"
          style={{ backgroundColor: shown(colour) }}
        />
        <span className="legend-text">{text}</span>
        {aside !== undefined && <span className="legend-aside">{aside}</span>}
      </button>
      {ref !== null && (
        <a
          className="legend-page"
          tabIndex={tabIndex}
          href={`#${ref.kind}-${ref.id}`}
          aria-label={`Page of ${text}`}
          onClick={open(ref)}
          {...names(ref, null)}
        >
          <span aria-hidden="true">›</span>
        </a>
      )}
      {goods.length > 0 && (
        <span className="legend-goods">
          {goods.map((good, i) => (
            <span key={good.text}>
              {i > 0 && ", "}
              <a
                className="page-link"
                tabIndex={tabIndex}
                href={`#${good.ref.kind}-${good.ref.id}`}
                onClick={open(good.ref)}
                {...names(good.ref, good.ref)}
              >
                {good.text}
              </a>
            </span>
          ))}
        </span>
      )}
    </li>
  );
}
