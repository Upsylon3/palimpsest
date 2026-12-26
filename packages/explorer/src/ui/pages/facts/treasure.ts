import {
  displayName,
  ownersOf,
  reignsOf,
  treasureWord,
  yearPart,
  type EntityRef,
  type SentencePart,
  type Treasure,
  type TreasureOwner,
  type TreasureWay,
  type World,
} from "@palimpsest/core";
import { capitalise } from "../../text.js";
import { joined, yearsText, type Fact } from "./common.js";
import { link, realmBare } from "./names.js";

/** The stay of a treasure in `year`, undefined while it is lost. */
const stayIn = (t: Treasure, year: number) =>
  t.stays.find((s) => s.from <= year && (s.until < 0 || s.until > year));

/** Who had it in `year`: "the Kingdom of X", or "the house of worship of Y". */
function keeper(world: World, o: TreasureOwner, year: number): SentencePart[] {
  if (o.religion >= 0)
    return ["the house of worship of ", link(world, "religion", o.religion, year)];
  if (o.realm < 0) return ["the people of the town"];
  const ref: EntityRef = { kind: "realm", id: o.realm };
  return ["the ", { ref, text: displayName(world, ref, Math.max(o.from, year)) }];
}

export function treasureFacts(world: World, ref: EntityRef, year: number): Fact[] {
  const h = world.society.history;
  const t = h.treasures[ref.id]!;
  const out: Fact[] = [{ label: "Kind", value: [capitalise(treasureWord(t))] }];
  const made: SentencePart[] = [
    "At ",
    link(world, "settlement", t.settlement, t.made),
    ", ",
    yearPart(t.made, `Year ${t.made}`),
  ];
  if (t.about !== null) made.push(", for ", link(world, "character", t.about.id, t.made));
  out.push({ label: t.kind === "jewel" ? "Found" : "Made", value: made });
  const stay = stayIn(t, year);
  const owner = ownersOf(h, t)
    .filter((o) => o.from <= year)
    .at(-1);
  if (stay !== undefined && owner !== undefined) {
    out.push({
      label: "Lies in",
      value: [link(world, "settlement", stay.settlement, year)],
      why: stay.event,
    });
    out.push({ label: "Belongs to", value: keeper(world, owner, year) });
  } else {
    const last = t.stays.filter((s) => s.from <= year).at(-1);
    if (last !== undefined)
      out.push({
        label: "Last seen",
        value: [
          "In ",
          link(world, "settlement", last.settlement, last.until),
          ", ",
          yearPart(last.until, `Year ${last.until}`),
        ],
      });
  }
  return out;
}

/** How an owner came to it, before a link to what happened. */
const CAME: Record<TreasureWay, string> = {
  made: "from the beginning",
  plunder: "taken in a sack",
  raid: "taken in a raid",
  spoils: "won with a town",
  carried: "carried along",
  bride: "brought by a bride",
  ransom: "given for a ruler's freedom",
  temple: "given out of piety",
  rescued: "saved by the faithful",
  seized: "taken from a house of worship",
  sale: "bought",
  found: "found again",
};

/** One line of the list of everybody who had a treasure. */
export interface OwnerRow {
  key: number;
  parts: SentencePart[];
  /** The rulers who had it, in order; none for a house of worship or a time it was lost. */
  rulers: SentencePart[];
  lost: boolean;
}

/** So many rulers are named for one owner. */
const RULERS = 3;

/** Everybody who had a treasure by `year`, in order, and the years nobody knew where it was. */
export function ownerRows(world: World, id: number, year: number): OwnerRow[] {
  const h = world.society.history;
  const t = h.treasures[id]!;
  const rows: OwnerRow[] = [];
  const owners = ownersOf(h, t).filter((o) => o.from <= year);
  const gap = (from: number, until: number): void => {
    const event = h.events.find(
      (e) =>
        e.year === from &&
        (e.type === "treasure-lost" || e.type === "treasure-stolen") &&
        e.subjects[0]?.id === id,
    );
    const why: SentencePart[] =
      event === undefined
        ? []
        : [
            ": ",
            {
              ref: { kind: "event", id: event.id },
              text: event.type === "treasure-stolen" ? "stolen" : "lost",
            },
          ];
    const gone = t.ended >= 0 && h.events[t.ended]!.year === from;
    rows.push({
      key: rows.length,
      parts: gone
        ? ["Destroyed in ", yearPart(from, `Year ${from}`)]
        : ["Nobody knew where it was (", ...yearsText(from, until, year), ")", ...why],
      rulers: [],
      lost: true,
    });
  };
  owners.forEach((o, i) => {
    const before = owners[i - 1];
    if (before !== undefined && before.until < o.from) gap(before.until, o.from);
    const how: SentencePart[] = o.withPlace
      ? [", with the town"]
      : [", ", { ref: { kind: "event", id: o.stay.event }, text: CAME[o.stay.how] }];
    const who: SentencePart[] =
      o.religion >= 0
        ? ["House of worship of ", link(world, "religion", o.religion, o.from)]
        : o.realm < 0
          ? ["The people of the town"]
          : [realmBare(world, o.realm)];
    const until = o.until < 0 ? h.years + 1 : o.until;
    const reigns =
      o.realm < 0
        ? []
        : h.reigns.filter(
            (r) =>
              r.realm === o.realm &&
              r.start <= Math.min(year, until) &&
              (r.start < until || r.start === o.from) &&
              (r.end < 0 || r.end > o.from),
          );
    const rulers = joined(
      reigns
        .slice(0, RULERS)
        .map((r) => [link(world, "character", r.ruler, Math.max(r.start, o.from))]),
      ", ",
    );
    if (reigns.length > RULERS) rulers.push(` and ${reigns.length - RULERS} more after them`);
    rows.push({
      key: rows.length,
      parts: [
        ...who,
        " at ",
        link(world, "settlement", o.settlement, Math.max(o.from, Math.min(year, o.from))),
        " (",
        ...yearsText(o.from, o.until, year),
        ")",
        ...how,
      ],
      rulers,
      lost: false,
    });
  });
  const last = owners.at(-1);
  if (last !== undefined && last.until >= 0 && last.until <= year) gap(last.until, -1);
  return rows;
}

/** The treasures that lie in a place, belong to a realm or a faith, or were made for somebody. */
export function treasureLists(world: World, ref: EntityRef, year: number): Fact[] {
  const h = world.society.history;
  if (h.treasures.length === 0) return [];
  const list = (label: string, all: readonly Treasure[]): Fact[] =>
    all.length === 0
      ? []
      : [
          {
            label,
            value: joined(
              all.map((t) => [link(world, "treasure", t.id, year), ` (${treasureWord(t)})`]),
              ", ",
            ),
          },
        ];
  const has = (is: (o: TreasureOwner) => boolean): Treasure[] =>
    h.treasures.filter((t) => {
      if (stayIn(t, year) === undefined) return false;
      const o = ownersOf(h, t)
        .filter((x) => x.from <= year)
        .at(-1);
      return o !== undefined && is(o);
    });
  switch (ref.kind) {
    case "settlement":
      return list(
        "Treasures",
        h.treasures.filter((t) => stayIn(t, year)?.settlement === ref.id),
      );
    case "realm":
      return list(
        "Treasures",
        has((o) => o.realm === ref.id),
      );
    case "religion":
      return list(
        "Treasures",
        has((o) => o.religion === ref.id),
      );
    case "character": {
      const own = h.treasures.filter((t) => t.about?.id === ref.id && t.made <= year);
      const mine = reignsOf(h, ref.id).filter((r) => r.start <= year);
      const held = h.treasures.filter(
        (t) =>
          !own.includes(t) &&
          ownersOf(h, t).some((o) =>
            mine.some(
              (r) =>
                r.realm === o.realm &&
                o.from <= year &&
                (r.end < 0 || r.end > o.from) &&
                (o.until < 0 || o.until > r.start),
            ),
          ),
      );
      return [...list("Made for them", own), ...list("Had", held)];
    }
    default:
      return [];
  }
}
