import type { EntityRef, Reign, SentencePart, World } from "@palimpsest/core";
import { useState } from "react";
import { Sentence } from "../Sentence.js";
import { link, reignTitle } from "./facts.js";

/** The reigns a list shows at first: the latest begun by the viewed year, then a few to come. */
const PAST_SHOWN = 8;
const LATER_SHOWN = 3;

/** How a reign began, when the list says it: a throne taken or elected to. */
const HOW_WORDS: Partial<Record<Reign["how"], string>> = {
  usurpation: ", took the throne",
  election: ", elected",
};

interface Props {
  world: World;
  /** The reigns, in order of their start. */
  reigns: readonly Reign[];
  year: number;
  /** What a row adds to the ruler: their house (a realm's list) or their title (a house's). */
  show: "house" | "title";
  onOpen: (ref: EntityRef) => void;
}

/**
 * A list of reigns: each ruler with their house or their title and years, the reigns begun by the
 * viewed year first (the latest shown, the earlier behind a button), then those to come, dimmed.
 */
export function ReignList({ world, reigns, year, show, onOpen }: Props) {
  const [allPast, setAllPast] = useState(false);
  const past = reigns.filter((r) => r.start <= year);
  const later = reigns.filter((r) => r.start > year);
  const hidden = allPast ? 0 : Math.max(0, past.length - PAST_SHOWN);
  const h = world.society.history;
  const row = (r: Reign): SentencePart[] => {
    const ruler = link(world, "character", r.ruler, Math.max(year, r.start));
    if (show === "title") return [ruler, ", ", ...reignTitle(world, r, Math.max(year, r.start))];
    const house = h.characters[r.ruler]?.dynasty ?? -1;
    return [
      ruler,
      ...(house >= 0 ? [" of ", link(world, "dynasty", house, Math.max(year, r.start))] : []),
      HOW_WORDS[r.how] ?? "",
      ` (${r.end < 0 || r.end > year ? `since Year ${r.start}` : `Year ${r.start} to ${r.end}`})`,
    ];
  };
  return (
    <>
      {hidden > 0 && (
        <button type="button" className="quiet-link" onClick={() => setAllPast(true)}>
          Show {hidden} earlier {hidden === 1 ? "reign" : "reigns"}
        </button>
      )}
      <ol className="reign-list">
        {past.slice(hidden).map((r) => (
          <li key={r.id}>
            <Sentence parts={row(r)} onOpen={onOpen} />
          </li>
        ))}
        {later.slice(0, LATER_SHOWN).map((r) => (
          <li key={r.id} className="later">
            <Sentence parts={row(r)} onOpen={onOpen} />
          </li>
        ))}
      </ol>
      {later.length > LATER_SHOWN && (
        <p className="reign-more">
          and {later.length - LATER_SHOWN} later{" "}
          {later.length - LATER_SHOWN === 1 ? "reign" : "reigns"}
        </p>
      )}
    </>
  );
}
