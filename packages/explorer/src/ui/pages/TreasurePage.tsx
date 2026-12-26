import { useState } from "react";
import { Sentence } from "../Sentence.js";
import { ownerRows } from "./facts/index.js";
import { PageFrame, type PageProps } from "./PageFrame.js";

/** So many of its owners the page shows at first: the latest. */
const SHOWN = 8;

/**
 * The page of a treasure: what it is and where it comes from, where it lies in the viewed year,
 * then everybody who had it, with the years it was lost, and its history.
 */
export function TreasurePage(props: PageProps) {
  const [all, setAll] = useState(false);
  const { world, entity, state } = props;
  const rows = ownerRows(world, entity.id, state.year);
  const hidden = all ? 0 : Math.max(0, rows.length - SHOWN);
  return (
    <PageFrame {...props} eventsTitle="History">
      {rows.length > 0 && (
        <section>
          <h3>Everybody who had it</h3>
          {hidden > 0 && (
            <button type="button" className="quiet-link" onClick={() => setAll(true)}>
              Show {hidden} earlier {hidden === 1 ? "owner" : "owners"}
            </button>
          )}
          <ol className="reign-list">
            {rows.slice(hidden).map((r) => (
              <li key={r.key} className={r.lost ? "gap" : undefined}>
                <Sentence parts={r.parts} />
                {r.rulers.length > 0 && (
                  <span className="owner-rulers">
                    <Sentence parts={r.rulers} />
                  </span>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
    </PageFrame>
  );
}
