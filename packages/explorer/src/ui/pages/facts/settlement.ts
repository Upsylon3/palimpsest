import {
  cargoAt,
  craftOpen,
  goodsOf,
  roadCourse,
  roadOpen,
  TRADE_INTERVAL,
  type EntityRef,
  type Good,
  type SentencePart,
  type World,
  type YearState,
} from "@palimpsest/core";
import { ownerOf } from "../../../state/year-state.js";
import { grouped } from "../../text.js";
import { andList, joined, LIST_MAX, ROLE_NAMES, type Fact } from "./common.js";
import { goodLinks } from "./good.js";
import type { Life } from "./life.js";
import { link, linkList } from "./names.js";
import { whyOf } from "./why.js";

const WAYS = { land: "by land", river: "by river", sea: "by sea" } as const;

/** The first goods a route carries, and how many more: "salt, wine, tea and 3 more". */
const fewGoods = (goods: readonly Good[]): string =>
  goods.length <= 4
    ? andList(goods)
    : `${goods.slice(0, 3).join(", ")} and ${goods.length - 3} more`;

/** Whom a market trades with, by the routes open in the year, the busiest first. */
function tradeOf(world: World, id: number, s: YearState): SentencePart[] {
  const at = Math.floor(s.year / TRADE_INTERVAL);
  const open = world.society.history.routes
    .filter((r) => (r.from === id || r.to === id) && s.routeActive[r.id] === 1)
    .sort((a, b) => (b.volume[at] ?? 0) - (a.volume[at] ?? 0) || a.id - b.id);
  const out = open
    .slice(0, LIST_MAX)
    .flatMap((r, i): SentencePart[] => [
      i === 0 ? "" : ", ",
      link(world, "settlement", r.from === id ? r.to : r.from, s.year),
      ` (${fewGoods(cargoAt(r, s.year))}, `,
      { ref: { kind: "route", id: r.id }, text: WAYS[r.mode] },
      ")",
    ]);
  if (open.length > LIST_MAX) out.push(` and ${open.length - LIST_MAX} more`);
  return out;
}

export function settlementFacts(world: World, ref: EntityRef, s: YearState, life: Life): Fact[] {
  const x = world.society.history.settlements[ref.id]!;
  const year = s.year;
  const living = life.phase === "alive";
  const ruler = ownerOf(s, x.province);
  const here = s.provincePeople[x.province] ?? -1;
  const facts: Fact[] = [];
  if (living) {
    facts.push(
      {
        label: "Role",
        value: [ROLE_NAMES[s.settlementRole[ref.id]!] ?? "Village"],
        why: whyOf(world, "settlement-role", ref.id, year),
      },
      { label: "Population", value: [grouped.format(s.settlementPopulation[ref.id]!)] },
    );
  } else {
    facts.push({
      label: "Role",
      value: [`Ruins of a ${(ROLE_NAMES[s.settlementRole[ref.id]!] ?? "Village").toLowerCase()}`],
    });
  }
  // The names it went by before the one it has in `year`, each until the year it was dropped.
  const before = x.names.filter((_, i) => i + 1 < x.names.length && x.names[i + 1]!.year <= year);
  if (before.length > 0) {
    const text = before
      .map(
        (n, i) =>
          `${world.society.names[n.nameId]?.text ?? "?"} (until Year ${x.names[i + 1]!.year})`,
      )
      .join(", ");
    const why = whyOf(world, "settlement-name", ref.id, year);
    facts.push({ label: "Formerly", value: [text], why });
  }
  facts.push(
    { label: "Province", value: [link(world, "province", x.province, year)] },
    {
      label: "Realm",
      value: ruler >= 0 ? [link(world, "realm", ruler, year)] : [here >= 0 ? "No realm" : "None"],
      why: whyOf(world, "owner", x.province, year),
    },
    { label: "People", value: [link(world, "people", here >= 0 ? here : x.people, year)] },
    { label: "Founded", value: [`Year ${x.founded}`] },
  );
  const h = world.society.history;
  const faith = s.provinceReligion[x.province] ?? -1;
  if (faith >= 0) {
    const why = whyOf(world, "province-religion", x.province, year);
    facts.push({ label: "Faith", value: [link(world, "religion", faith, year)], why });
  }
  if (living) {
    const { makes, lacks } = goodsOf(world, x.province, s);
    if (makes.length > 0) facts.push({ label: "Makes", value: goodLinks(world, makes, year) });
    if (lacks.length > 0) facts.push({ label: "Short of", value: goodLinks(world, lacks, year) });
    const trade = tradeOf(world, ref.id, s);
    if (trade.length > 0) facts.push({ label: "Trades with", value: trade });
  }
  // What it makes for others, and what it made once.
  const crafts = h.crafts.filter((c) => c.settlement === ref.id && c.since <= year);
  const now = crafts.filter((c) => craftOpen(c, year));
  if (living && now.length > 0) {
    facts.push({
      label: "Known for",
      value: joined(
        now.map((c) => ["its ", ...goodLinks(world, [c.good], year), ` (since Year ${c.since})`]),
        " and ",
      ),
      why: whyOf(world, "craft", now.at(-1)!.id, year),
    });
  }
  // The great roads that lead through it.
  const roads = h.roads.filter(
    (r) => roadOpen(r, year) && roadCourse(r, year).stops.includes(ref.id),
  );
  if (living && roads.length > 0) {
    facts.push({
      label: "On",
      value: linkList(
        world,
        "road",
        roads.map((r) => r.id),
        year,
      ),
    });
  }
  const once = crafts.filter((c) => !craftOpen(c, year));
  if (once.length > 0) {
    facts.push({
      label: "Once known for",
      value: joined(
        once.map((c) => [
          "its ",
          ...goodLinks(world, [c.good], year),
          ` (Year ${c.since} to ${c.until})`,
        ]),
        ", ",
      ),
      why: whyOf(world, "craft", once.at(-1)!.id, year),
    });
  }
  const landmarks = h.landmarks
    .filter((l) => l.settlement === ref.id && l.begun <= year)
    .map((l) => l.id);
  if (landmarks.length > 0) {
    facts.push({ label: "Landmarks", value: linkList(world, "landmark", landmarks, year) });
  }
  if (life.phase === "ended") {
    facts.push({ label: "Abandoned", value: [`Year ${x.abandoned}`] });
  }
  return facts;
}
