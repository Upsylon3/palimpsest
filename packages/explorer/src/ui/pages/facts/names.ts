import {
  displayName,
  glossLine,
  settlementNameAt,
  type EntityKind,
  type EntityRef,
  type SentencePart,
  type World,
} from "@palimpsest/core";
import { provinceNameAt } from "../../map-info.js";
import { capitalise } from "../../text.js";
import { LIST_MAX } from "./common.js";

const NO_NAME_NOUN: Partial<Record<EntityKind, string>> = {
  province: "province",
  landmass: "landmass",
  water: "sea",
  lake: "lake",
  river: "river",
  range: "mountain range",
};

/**
 * The name record id of an entity of a kind that has one, else -1: for a settlement, the name it
 * went by in `year` (its founding name without one).
 */
export function nameIdOf(world: World, ref: EntityRef, year = -1): number {
  const s = world.society;
  const f = s.features;
  switch (ref.kind) {
    case "province":
      return f.province[ref.id] ?? -1;
    case "landmass":
      return f.landmass[ref.id] ?? -1;
    case "water":
      return f.waterBody[ref.id] ?? -1;
    case "lake":
      return f.lake[ref.id] ?? -1;
    case "river":
      return f.river[ref.id] ?? -1;
    case "realm":
      return s.history.realms[ref.id]?.nameId ?? -1;
    case "settlement":
      return year < 0
        ? (s.history.settlements[ref.id]?.nameId ?? -1)
        : settlementNameAt(s.history, ref.id, year);
    case "people":
      return s.peoples[ref.id]?.nameId ?? -1;
    case "language":
      return s.languages[ref.id]?.nameId ?? -1;
    case "range":
      return f.range[ref.id] ?? -1;
    case "volcano":
      return f.volcano[ref.id] ?? -1;
    case "character":
      return s.history.characters.get(ref.id)?.nameId ?? -1;
    case "dynasty":
      return s.history.dynasties[ref.id]?.nameId ?? -1;
    case "religion":
      return s.history.religions[ref.id]?.nameId ?? -1;
    case "landmark":
      return s.history.landmarks[ref.id]?.nameId ?? -1;
    case "treasure":
      return s.history.treasures[ref.id]?.nameId ?? -1;
    default:
      return -1;
  }
}

/** The year the name of an entity was coined, or null when it has none. */
export function coinedYearOf(world: World, ref: EntityRef, year = -1): number | null {
  const id = nameIdOf(world, ref, year);
  const record = id >= 0 ? world.society.names[id] : undefined;
  return record === undefined ? null : record.coinedYear;
}

/**
 * What a page or a link calls an entity in `year`: `displayName`, except that a province or a
 * feature is not named before the year its name was coined ("Unnamed province", "Unnamed river").
 * A province goes through `provinceNameAt`, so nothing shows a province name before it exists.
 */
export function titleOf(world: World, ref: EntityRef, year: number): string {
  return capitalise(plainTitle(world, ref, year));
}

/** `titleOf` as it stands in a running sentence, before any capital. */
function plainTitle(world: World, ref: EntityRef, year: number): string {
  if (ref.kind === "province") {
    return provinceNameAt(world, ref.id, year) ?? "Unnamed province";
  }
  const noun = NO_NAME_NOUN[ref.kind];
  if (noun !== undefined) {
    const coined = coinedYearOf(world, ref);
    if (coined === null || coined > year) return `Unnamed ${noun}`;
  }
  return displayName(world, ref, year);
}

/** The meaning of an entity's name (`'white ford' in Old Tessic`) once it is named, else null. */
export function nameLine(world: World, ref: EntityRef, year: number): string | null {
  const coined = coinedYearOf(world, ref, year);
  if (coined === null || coined > year) return null;
  return glossLine(world, nameIdOf(world, ref, year), year);
}

/** A link to an entity, named as `titleOf` names it in `year`. */
export function link(world: World, kind: EntityKind, id: number, year: number): SentencePart {
  return { ref: { kind, id }, text: plainTitle(world, { kind, id }, year) };
}

/** "A, B and C" as parts, at most `LIST_MAX` links, then "and N more". Empty: `none`. */
export function linkList(
  world: World,
  kind: EntityKind,
  ids: readonly number[],
  year: number,
  none = "None",
): SentencePart[] {
  if (ids.length === 0) return [none];
  const shown = ids.slice(0, LIST_MAX);
  const out: SentencePart[] = [];
  shown.forEach((id, i) => {
    if (i > 0) out.push(i === shown.length - 1 && ids.length === shown.length ? " and " : ", ");
    out.push(link(world, kind, id, year));
  });
  if (ids.length > shown.length) out.push(` and ${ids.length - shown.length} more`);
  return out;
}

/** A realm linked by its bare name, as a ruler's title names it ("King of Grogrima"). */
export function realmBare(world: World, id: number): SentencePart {
  const r = world.society.history.realms[id]!;
  return { ref: { kind: "realm", id }, text: world.society.names[r.nameId]?.text ?? `Realm ${id}` };
}
