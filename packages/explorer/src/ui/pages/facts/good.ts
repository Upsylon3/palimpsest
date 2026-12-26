import {
  CRAFTS,
  GOODS,
  INNOVATIONS,
  cargoAt,
  craftOpen,
  isRare,
  makersOf,
  roadOpen,
  sourceOpen,
  type EntityRef,
  type Good,
  type SentencePart,
  type World,
  type YearState,
} from "@palimpsest/core";
import { joined, LIST_MAX, yearsText, type Fact } from "./common.js";
import { link, linkList } from "./names.js";

/** Goods as links to their pages: "salt, wine and tea". */
export function goodLinks(world: World, goods: readonly Good[], year: number): SentencePart[] {
  return goods.flatMap((g, i) => [
    ...(i === 0 ? [] : [i === goods.length - 1 ? " and " : ", "]),
    link(world, "good", GOODS.indexOf(g), year),
  ]);
}

/** The first of a list, each with its years, then how many more there are. */
function listed(
  rows: readonly { what: SentencePart[]; from: number; end: number }[],
  year: number,
): SentencePart[] {
  const more = rows.length - LIST_MAX;
  return [
    ...joined(
      rows.slice(0, LIST_MAX).map((r) => [...r.what, " (", ...yearsText(r.from, r.end, year), ")"]),
      ", ",
    ),
    ...(more > 0 ? [` and ${more} more`] : []),
  ];
}

/** Where a good comes from in the year, where it came from before, and how it travels. */
export function goodFacts(world: World, ref: EntityRef, s: YearState): Fact[] {
  const h = world.society.history;
  const good = GOODS[ref.id]!;
  const year = s.year;
  const facts: Fact[] = [];
  const list = (label: string, rows: Parameters<typeof listed>[0]): void => {
    if (rows.length > 0) facts.push({ label, value: listed(rows, year) });
  };

  const crafts = h.crafts
    .filter((c) => c.good === good && c.since <= year)
    .map((c) => ({
      what: [link(world, "settlement", c.settlement, year)],
      from: c.since,
      end: c.until,
      open: craftOpen(c, year),
      size: s.settlementPopulation[c.settlement]!,
    }));
  const sources = h.sources
    .filter((x) => x.good === good && x.found <= year)
    .map((x) => {
      const people = (p: number): number => s.provincePopulation[p]!;
      const [first, ...rest] = [...x.provinces].sort((a, b) => people(b) - people(a));
      return {
        what: [
          link(world, "province", first!, year),
          rest.length > 0 ? ` and ${rest.length} more` : "",
        ],
        from: x.found,
        end: x.spent,
        open: sourceOpen(x, year),
        size: people(first!),
      };
    });
  const craft = CRAFTS.find((c) => c.good === good);
  const from = craft !== undefined ? crafts : sources;
  if (craft !== undefined || isRare(good)) {
    const now = from.filter((x) => x.open).sort((a, b) => b.size - a.size);
    const nobody = from.length > 0 ? "Nowhere now" : "Nowhere yet";
    const label = craft !== undefined ? "Made in" : "Found in";
    facts.push({ label, value: now.length > 0 ? listed(now, year) : [nobody] });
    list("Once from", from.filter((x) => !x.open).reverse());
  } else {
    const makers = makersOf(world, good, s);
    if (makers.length > 0)
      facts.push({ label: "Mostly from", value: linkList(world, "province", makers, year) });
  }
  const wars = h.wars.filter((w) => w.good === ref.id && w.started <= year);
  if (wars.length > 0)
    facts.push({
      label: "Fought for in",
      value: [
        ...linkList(
          world,
          "war",
          wars.slice(-LIST_MAX).map((w) => w.id),
          year,
        ),
        ...(wars.length > LIST_MAX ? [` and ${wars.length - LIST_MAX} before`] : []),
      ],
    });
  const invention = INNOVATIONS.findIndex((x) => x.id === craft?.takes);
  if (invention >= 0 && h.innovations[invention]!.year >= 0) {
    const known = h.innovations[invention]!.year;
    if (known <= year)
      facts.push({
        label: "Takes",
        value: [link(world, "innovation", invention, year), ` (since Year ${known})`],
      });
  }

  const open = h.routes.filter((r) => s.routeActive[r.id] === 1);
  const carry = open.filter((r) => cargoAt(r, year).includes(good));
  const main = carry.filter((r) => cargoAt(r, year)[0] === good).length;
  if (open.length > 0) {
    const lead = main === 0 ? "" : `, the main good of ${main === carry.length ? "all" : main}`;
    facts.push({
      label: "Carried by",
      value: [`${carry.length === 0 ? "None" : carry.length} of ${open.length} routes${lead}`],
    });
  }
  // The first route that ever took it along.
  const trips = h.routes.flatMap((r) => {
    const c = r.cargo.find((x) => x.goods.includes(good));
    return c === undefined ? [] : [{ route: r.id, year: c.year }];
  });
  const first = trips.reduce<(typeof trips)[number] | undefined>(
    (a, b) => (a === undefined || b.year < a.year ? b : a),
    undefined,
  );
  if (first !== undefined && first.year <= year)
    facts.push({
      label: "First traded",
      value: [`Year ${first.year}, on `, link(world, "route", first.route, first.year)],
    });
  const roads = h.roads
    .filter((r) => r.good === good && r.begun <= year)
    .map((r) => ({
      what: [link(world, "road", r.id, year)],
      from: r.begun,
      end: r.ended,
      open: roadOpen(r, year),
    }));
  list(
    "Great road",
    roads.filter((r) => r.open),
  );
  list("Older roads", roads.filter((r) => !r.open).reverse());
  return facts;
}
