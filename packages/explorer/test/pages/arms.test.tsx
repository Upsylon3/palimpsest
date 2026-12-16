import type { Arms as ArmsRecord, Ordinary, Partition } from "@palimpsest/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Arms } from "../../src/ui/heraldry/Arms.js";

/** The shapes of drawn arms: each path's outline, fill and placement, in drawing order. */
function pathsOf(arms: ArmsRecord): string[] {
  const svg = renderToStaticMarkup(<Arms arms={arms} />);
  return [...svg.matchAll(/<(path|rect)\b([^>]*)\/?>/g)].map(([, tag, attrs]) => {
    const pick = (name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attrs!)?.[1] ?? "";
    const at = pick("transform");
    const shape = pick("d") || `${pick("width")}x${pick("height")}`;
    return `${tag} ${shape} fill=${pick("fill")}${at === "" ? "" : ` at ${at}`}`;
  });
}

const base: ArmsRecord = {
  partition: "plain",
  field: ["azure", "azure"],
  ordinary: null,
  ordinaryTincture: "or",
  charge: null,
  chargeTincture: "argent",
  chargeCount: 1,
  difference: null,
};

/** Six arms that between them use every partition, six ordinaries and the three differences. */
const FIXED: ArmsRecord[] = [
  { ...base, ordinary: "fess", charge: "mullet", chargeCount: 3 },
  {
    ...base,
    partition: "per-pale",
    field: ["or", "gules"],
    ordinary: "pale",
    ordinaryTincture: "azure",
    difference: "label",
  },
  {
    ...base,
    partition: "per-fess",
    field: ["argent", "vert"],
    ordinary: "bend",
    ordinaryTincture: "sable",
    charge: "roundel",
    chargeTincture: "gules",
    chargeCount: 2,
    difference: "canton",
  },
  {
    ...base,
    partition: "per-bend",
    field: ["gules", "or"],
    ordinary: "chevron",
    ordinaryTincture: "argent",
    charge: "stag",
    chargeTincture: "sable",
    difference: "bordure",
  },
  {
    ...base,
    partition: "quarterly",
    field: ["argent", "sable"],
    ordinary: "cross",
    ordinaryTincture: "gules",
  },
  {
    ...base,
    field: ["vert", "vert"],
    ordinary: "chief",
    charge: "oak",
    chargeTincture: "or",
    chargeCount: 3,
  },
];

const PARTITIONS: Partition[] = ["plain", "per-pale", "per-fess", "per-bend", "quarterly"];
const ORDINARIES: Ordinary[] = [
  "fess",
  "pale",
  "bend",
  "chevron",
  "cross",
  "saltire",
  "chief",
  "bordure",
];

test("Arms renders each partition and ordinary", () => {
  expect(FIXED.map(pathsOf)).toMatchSnapshot();
  // Every partition and every ordinary draws something of its own.
  const field = PARTITIONS.map((partition) =>
    pathsOf({ ...base, partition, field: ["or", "gules"] }).join("|"),
  );
  expect(new Set(field).size).toBe(PARTITIONS.length);
  const ordinary = ORDINARIES.map((o) => pathsOf({ ...base, ordinary: o }).join("|"));
  expect(new Set([pathsOf(base).join("|"), ...ordinary]).size).toBe(ORDINARIES.length + 1);
  // The blazon is the image's text alternative.
  const svg = renderToStaticMarkup(<Arms arms={FIXED[0]!} />);
  expect(svg).toContain('role="img"');
  expect(svg).toContain('aria-label="Azure, a fess or between three mullets argent"');
});
