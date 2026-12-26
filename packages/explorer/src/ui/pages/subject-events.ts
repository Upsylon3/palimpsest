import type { EntityRef, World } from "@palimpsest/core";
import type { WorldIndex } from "../../worker/index-build.js";

/**
 * The events of a subject, as ascending event ids. Realms, settlements, provinces, peoples and
 * wars have a row in the index; a language lists the founding and splitting of the peoples that
 * speak it; the world lists the notable events; an event is its own; a landmass, water, lake or
 * river has none (its page says who named it and when).
 */
export function subjectEvents(index: WorldIndex, ref: EntityRef): number[] {
  const row = (csr: { start: Int32Array; items: Int32Array }): number[] => {
    if (ref.id < 0 || ref.id + 1 >= csr.start.length) return [];
    return Array.from(csr.items.subarray(csr.start[ref.id]!, csr.start[ref.id + 1]!));
  };
  switch (ref.kind) {
    case "realm":
      return row(index.byRealm);
    case "settlement":
      return row(index.bySettlement);
    case "province":
      return row(index.byProvince);
    case "people":
      return row(index.byPeople);
    case "war":
      return row(index.byWar);
    case "language":
      return row(index.byLanguage);
    case "character":
      return row(index.byCharacter);
    case "dynasty":
      return row(index.byDynasty);
    case "religion":
      return row(index.byReligion);
    case "landmark":
      return row(index.byLandmark);
    case "route":
      return row(index.byRoute);
    case "epidemic":
      return row(index.byEpidemic);
    case "innovation":
      return row(index.byInnovation);
    case "volcano":
      return row(index.byVolcano);
    case "book":
      return row(index.byBook);
    case "treasure":
      return row(index.byTreasure);
    case "road":
      return row(index.byRoad);
    case "good":
      return row(index.byGood);
    case "world":
      return Array.from(index.notable);
    case "event":
      return [ref.id];
    default:
      return [];
  }
}

/** The ids of events split at `year`: those up to it, and those after it ("Later"). */
export function splitEvents(
  world: World,
  ids: readonly number[],
  year: number,
): { past: number[]; later: number[] } {
  const events = world.society.history.events;
  return {
    past: ids.filter((id) => events[id]!.year <= year),
    later: ids.filter((id) => events[id]!.year > year),
  };
}
