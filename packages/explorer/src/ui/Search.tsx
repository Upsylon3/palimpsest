import type { EntityRef, World } from "@palimpsest/core";
import { memo, useEffect, useId, useMemo, useState, type KeyboardEvent } from "react";
import type { WorldIndex } from "../worker/index-build.js";
import { lifeOf } from "./pages/facts/index.js";
import { useReader } from "./reader.js";
import { RadioRow } from "./RadioRow.js";
import {
  SEARCH_FILTERS,
  SEARCH_LIMIT,
  search,
  searchAnnouncement,
  type SearchFilter,
} from "./search-index.js";

interface Props {
  world: World;
  index: WorldIndex;
  /** The year the map shows: names, kinds and what exists are those of that year. */
  year: number;
  /** Opens the page of a hit (and pans the map to a place), as following a link does. */
  /** Told what a hit opened, after the reader. */
  onOpen?: (ref: EntityRef) => void;
}

/**
 * The search box: a combobox over a listbox of the names that match what is typed, as they are
 * called in the viewed year. Arrow keys move through the hits, Enter opens the highlighted one (the
 * first until an arrow key moves it) and a click opens the one clicked; Escape closes the list and
 * empties the box. The focus stays in the box when a hit opens, so closing the page gives it back
 * here and the next search starts where the last one did.
 */
/** Memoised: a hover elsewhere re-renders the map screen, not the search. */
export const Search = memo(function Search({ world, index, year, onOpen }: Props) {
  const reader = useReader();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [listed, setListed] = useState(true);
  const [filter, setFilter] = useState<SearchFilter>("all");
  const id = useId();
  // One name more than the list holds is asked for, to know whether the list was cut.
  const found = useMemo(
    () => search(index, world, query, year, SEARCH_LIMIT + 1, filter),
    [index, world, query, year, filter],
  );
  const hits = useMemo(() => found.slice(0, SEARCH_LIMIT), [found]);
  const shown = listed && hits.length > 0;
  const current = Math.min(active, Math.max(0, hits.length - 1));
  // The hit the arrows or the pointer are on is lit up on the map while the list shows.
  const lit = shown ? (hits[current]?.ref ?? null) : null;
  const litKey = lit === null ? "" : `${lit.kind}:${lit.id}`;
  useEffect(() => {
    if (lit === null) return;
    reader.hover(lit);
    return () => reader.unhover(lit);
    // Keyed by the hit, not the object: a new list with the same hit keeps it lit.
  }, [litKey, reader]);
  const optionId = (i: number): string => `${id}-option-${i}`;

  const choose = (i: number): void => {
    const hit = hits[i];
    if (hit === undefined) return;
    setQuery("");
    setActive(0);
    setListed(false);
    reader.open(hit.ref);
    onOpen?.(hit.ref);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        if (hits.length === 0) return;
        e.preventDefault();
        setListed(true);
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActive((current + step + hits.length) % hits.length);
        return;
      }
      case "Enter":
        if (shown) {
          e.preventDefault();
          choose(current);
        }
        return;
      case "Escape":
        if (query !== "" || shown) {
          e.preventDefault();
          e.stopPropagation();
          setQuery("");
          setActive(0);
          setListed(false);
        }
        return;
    }
  };

  return (
    <div
      className="map-search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setListed(false);
      }}
    >
      <input
        type="text"
        role="combobox"
        className="search-input"
        aria-label="Search the world"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? `${id}-list` : undefined}
        aria-activedescendant={shown ? optionId(current) : undefined}
        placeholder="Search names"
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setListed(true);
        }}
        onFocus={() => setListed(true)}
        onKeyDown={onKeyDown}
      />
      {listed && query.trim() !== "" && (
        <div
          className="search-drop"
          // A click must not take the focus off the box: the list would close before it landed,
          // and a chosen filter would leave the box no longer taking what is typed.
          onMouseDown={(e) => e.preventDefault()}
        >
          <RadioRow
            label="Search for"
            className="search-filters"
            options={SEARCH_FILTERS}
            value={filter}
            onChange={setFilter}
          />
          {hits.length > 0 ? (
            <ul
              id={`${id}-list`}
              className="search-list"
              role="listbox"
              aria-label="Search results"
            >
              {hits.map((hit, i) => {
                const phase = lifeOf(world, hit.ref, year).phase;
                const later = phase === "unborn" || phase === "ended";
                return (
                  <li
                    key={`${hit.ref.kind}:${hit.ref.id}`}
                    id={optionId(i)}
                    role="option"
                    aria-selected={i === current}
                    className={later ? "search-option search-later" : "search-option"}
                    onClick={() => choose(i)}
                    onMouseMove={() => i !== current && setActive(i)}
                  >
                    <span className="search-text">{hit.text}</span>
                    <span className="search-kind">{hit.kindLabel}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="search-empty" aria-hidden="true">
              No name matches.
            </p>
          )}
        </div>
      )}
      <span className="visually-hidden" role="status">
        {!listed || query.trim() === "" ? "" : searchAnnouncement(found.length)}
      </span>
    </div>
  );
});
