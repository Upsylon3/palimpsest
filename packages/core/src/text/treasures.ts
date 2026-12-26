import { GOODS } from "../history/goods";
import type { Treasure } from "../history/types";
import type { World } from "../world/types";
import { displayName, type SentencePart } from "./entity";
import { rulerName } from "./rulers";

/** What a treasure is, by its kind and what it is made of: "sword", "silk robe", "pearl". */
export function treasureWord(t: Treasure): string {
  const good = GOODS[t.good];
  switch (t.kind) {
    case "jewel":
      return good === "pearls" ? "pearl" : good === "amber" ? "piece of amber" : "jewel";
    case "robe":
      return good === "silk" ? "silk robe" : "tapestry";
    case "vase":
      return good === "glass" ? "glass bowl" : "porcelain vase";
    default:
      return t.kind;
  }
}

/** The name of a treasure alone: "Oruva". */
export const treasureName = (world: World, id: number, fallback = "a treasure"): string =>
  world.society.names[world.society.history.treasures[id]?.nameId ?? -1]?.text ?? fallback;

/**
 * What a treasure is and whose or where from: "the crown of the Empire of Vesta", "the sword of
 * Oru II", "a pearl from Oruthe". Links name things as they were called when it was made.
 */
export function treasureGloss(world: World, t: Treasure): SentencePart[] {
  const word = treasureWord(t);
  const { events } = world.society.history;
  if (t.about !== null) {
    const { id } = t.about;
    const realm = events[t.stays[0]!.event]?.realms[0] ?? -1;
    const text = t.kind === "sword" ? rulerName(world, id, realm, t.made) : undefined;
    const ref = { kind: "character" as const, id };
    return [`the ${word} of `, { ref, text: text ?? displayName(world, ref, t.made) }];
  }
  if (t.kind === "crown") {
    const ref = { kind: "realm" as const, id: events[t.stays[0]!.event]?.realms[0] ?? -1 };
    return ["the crown of the ", { ref, text: displayName(world, ref, t.made) }];
  }
  const ref = { kind: "settlement" as const, id: t.settlement };
  return [`a ${word} from `, { ref, text: displayName(world, ref, t.made) }];
}
