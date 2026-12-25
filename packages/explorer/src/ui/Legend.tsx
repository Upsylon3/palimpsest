import type { EntityRef } from "@palimpsest/core";
import { useId, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import type { Legend as LegendData, LegendEntry } from "../map/overlay/legend.js";
import { LEGEND_MAX } from "../map/overlay/tints.js";
import { useReader } from "./reader.js";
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
}

/** Up and Down move between the entries of a list. */
function moveInList(e: KeyboardEvent<HTMLElement>): void {
  const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
  if (step === 0) return;
  const entries = [...e.currentTarget.querySelectorAll<HTMLElement>(".legend-entry")];
  const at = entries.findIndex((el) => el.closest("li")!.contains(document.activeElement));
  const to = entries[at + step];
  if (at < 0 || to === undefined) return;
  e.preventDefault();
  to.focus();
}

/**
 * What the colours of the map view mean in the viewed year, under the view button. It is a tool as
 * well: pointing at an entry (or moving the focus to it) lights up on the map what comes under it,
 * and a click leaves only that in colour, until the next click on it, "Show all" or Escape. An
 * arrow beside an entry that names something opens its page; a kind of goods has the names of its
 * goods there instead. The first LEGEND_MAX entries are listed until the reader asks for the rest.
 * Folded, it keeps its heading, and the entry that is alone in colour.
 */
export function Legend({
  title,
  legend: { entries, note, foot },
  only,
  isOpen,
  onOpen,
  onOnly,
  ...rest
}: Props) {
  const id = useId();
  const [isWhole, setWhole] = useState(false);
  const first = isWhole ? entries : entries.slice(0, LEGEND_MAX);
  const chosen = entries.find((e) => e.id === only);
  const listed = !isOpen
    ? entries.filter((e) => e === chosen)
    : chosen === undefined || first.includes(chosen)
      ? first
      : [...first, chosen];
  const more = entries.length - listed.length;
  return (
    <div className="map-legend" role="group" aria-label={`Legend: ${title}`} data-cards="beside">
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
        {isOpen && note !== null && <p className="legend-note">{note}</p>}
        {listed.length > 0 && (
          <ul className={only === null ? "" : "has-only"} onKeyDown={moveInList}>
            {listed.map((entry) => (
              <Row
                key={entry.id}
                {...rest}
                entry={entry}
                isOnly={entry.id === only}
                onClick={() => onOnly(entry.id === only ? null : entry.id)}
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
  under,
  areLines,
  shown,
  onClick,
  onPoint,
}: Pick<Props, "under" | "areLines" | "shown" | "onPoint"> & {
  entry: LegendEntry;
  isOnly: boolean;
  onClick: () => void;
}) {
  const reader = useReader();
  const { id, colour, text, aside, ref, goods = [] } = entry;
  const point = (good: EntityRef | null): void => onPoint({ id, colour, good });
  /** The light of the map, for as long as the pointer or the keyboard is on something of the row. */
  const lights = (good: EntityRef | null) => ({
    // A finger does not rest on an entry: it lights nothing on its way to a tap.
    onPointerEnter: (e: PointerEvent) => e.pointerType !== "touch" && point(good),
    onFocus: (e: FocusEvent) => e.currentTarget.matches(":focus-visible") && point(good),
    onBlur: () => onPoint(null),
  });
  /** The same, with the card of what it names. */
  const names = (of: EntityRef, good: EntityRef | null) => {
    const { onPointerEnter, onPointerLeave, onFocus, onBlur } = linkHandlers(reader, of);
    const light = lights(good);
    return {
      onPointerEnter: (e: PointerEvent) => (onPointerEnter(e), light.onPointerEnter(e)),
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
      onPointerLeave={() => onPoint(null)}
    >
      <button
        type="button"
        className="legend-entry"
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
