import type { World } from "@palimpsest/core";
import { useMemo, useState } from "react";
import { Sentence } from "../Sentence.js";
import { link } from "./facts.js";
import { sortRows, type RankColumn, type RankRow } from "./summary.js";

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

const COLUMNS: readonly { key: RankColumn; label: string; format: (n: number) => string }[] = [
  { key: "land", label: "Provinces", format: (n) => whole.format(n) },
  { key: "area", label: "km²", format: (n) => compact.format(n) },
  { key: "people", label: "People", format: (n) => compact.format(n) },
  { key: "wealth", label: "Wealth", format: (n) => compact.format(n) },
  { key: "age", label: "Age", format: (n) => whole.format(n) },
];

/**
 * Every realm alive in the year, as a table ("Realms ranked") sorted by any column: a header
 * click sorts on it, the most first, and a second click reverses; the sorted header says so with
 * `aria-sort`. Each realm is a link like any other.
 */
export function RealmRankings({
  world,
  year,
  rows,
}: {
  world: World;
  year: number;
  rows: readonly RankRow[];
}) {
  const [sort, setSort] = useState<{ column: RankColumn; descending: boolean }>({
    column: "land",
    descending: true,
  });
  const sorted = useMemo(
    () => sortRows(rows, sort.column, sort.descending),
    [rows, sort.column, sort.descending],
  );
  return (
    <table className="rank-table" aria-label="Realms ranked">
      <thead>
        <tr>
          <th scope="col">Realm</th>
          {COLUMNS.map((c) => (
            <th
              key={c.key}
              scope="col"
              aria-sort={
                sort.column !== c.key ? "none" : sort.descending ? "descending" : "ascending"
              }
            >
              <button
                type="button"
                onClick={() =>
                  setSort((was) =>
                    was.column === c.key
                      ? { column: c.key, descending: !was.descending }
                      : { column: c.key, descending: true },
                  )
                }
              >
                {c.label}
              </button>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sorted.map((r) => (
          <tr key={r.realm} data-realm={r.realm}>
            <th scope="row">
              <Sentence parts={[link(world, "realm", r.realm, year)]} />
            </th>
            {COLUMNS.map((c) => (
              <td key={c.key}>{c.format(r[c.key])}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
