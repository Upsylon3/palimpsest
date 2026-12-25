import { Fragment } from "react";
import type { Legend as LegendData } from "../map/overlay/legend.js";
import { useReader } from "./reader.js";
import { linkHandlers } from "./Sentence.js";

interface Props {
  title: string;
  legend: LegendData;
  /** The colour that an entry's has on the map. */
  shown: (colour: string) => string;
}

/**
 * What the colours of the map view mean in the viewed year, in the lower left corner above the
 * scale bar. An entry that names a faith, a people or goods is a link like any other: it lights its
 * provinces or its routes on the map, shows its card and opens its page.
 */
export function Legend({ title, legend, shown }: Props) {
  const reader = useReader();
  return (
    <div className="map-legend" role="group" aria-label={`Legend: ${title}`}>
      <p className="legend-title">{title}</p>
      {legend.note !== null ? (
        <p className="legend-note">{legend.note}</p>
      ) : (
        <ul>
          {legend.entries.map((e, i) => (
            <li key={`${i}-${e.text}`}>
              <span
                className="chip"
                aria-hidden="true"
                style={{ backgroundColor: shown(e.colour) }}
              />
              {e.each !== undefined ? (
                <span>
                  {e.each.map((x, n) => (
                    <Fragment key={x.text}>
                      {n === 0 ? "" : n === e.each!.length - 1 ? " and " : ", "}
                      <a
                        className="page-link"
                        href={`#${x.ref.kind}-${x.ref.id}`}
                        {...linkHandlers(reader, x.ref)}
                      >
                        {x.text}
                      </a>
                    </Fragment>
                  ))}
                </span>
              ) : e.ref === null ? (
                <span>{e.text}</span>
              ) : (
                <a
                  className="page-link"
                  href={`#${e.ref.kind}-${e.ref.id}`}
                  {...linkHandlers(reader, e.ref)}
                >
                  {e.text}
                </a>
              )}
              {e.way !== undefined && <span className="legend-way">{e.way}</span>}
            </li>
          ))}
        </ul>
      )}
      {legend.more > 0 && <p className="legend-more">and {legend.more} more</p>}
    </div>
  );
}
