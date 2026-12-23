import type { HistoryEvent } from "../history/types";
import type { World } from "../world/types";
import { capitalise } from "./capitalise";
import type { EntityKind, EntityRef, SentencePart } from "./entity";
import { factAbout } from "./context";
import { joinList, parts } from "./parts";
import { wordingOrder } from "./voice";
import { WORDINGS } from "./wordings";
import { Writer } from "./writer";

export type { EntityKind, EntityRef, SentencePart } from "./entity";
export { describeCause } from "./causes";

/** A sentence and the fact that follows it are no longer than this together. */
const LONGEST = 220;

const plain = (sentence: readonly SentencePart[]): string =>
  sentence.map((p) => (typeof p === "string" ? p : p.text)).join("");

/** The sentence of the first wording that suits the event, in the order of the world's voice. */
function worded(world: World, event: HistoryEvent, w: Writer): SentencePart[] {
  const wordings = WORDINGS[event.type];
  for (const i of wordingOrder(world.settings.seed, event.type, event.id, wordings.length)) {
    const said = wordings[i]!(w);
    if (said !== null) return parts(...said);
  }
  return [];
}

/**
 * The sentence for an event, built only from the record, in one of the wordings of its kind that
 * the world's voice favours (`wordingOrder`). Every link refers to the event's own place,
 * participants or causes; any participant a wording leaves out is added at the end, so the sentence
 * always names them all. When the rest of the record knows something worth a word about it
 * (`factAbout`), a short second sentence says so, unless `alone`: while a history still runs, there
 * is no record yet.
 */
export function describeEvent(world: World, event: HistoryEvent, alone = false): SentencePart[] {
  const w = new Writer(world, event);
  let sentence = worded(world, event, w);
  const first = sentence[0];
  if (typeof first === "string") sentence[0] = capitalise(first);

  const linked = new Set(
    sentence
      .filter((p): p is { ref: EntityRef; text: string } => typeof p !== "string" && "ref" in p)
      .map((p) => `${p.ref.kind}:${p.ref.id}`),
  );
  const missing: SentencePart[][] = [];
  const need = (kind: EntityKind, id: number): void => {
    if (id < 0 || linked.has(`${kind}:${id}`)) return;
    linked.add(`${kind}:${id}`);
    missing.push(w.link(kind, id, ""));
  };
  need("province", event.province);
  event.realms.forEach((id) => need("realm", id));
  event.peoples.forEach((id) => need("people", id));
  event.settlements.forEach((id) => need("settlement", id));
  event.wars.forEach((id) => need("war", id));
  if (missing.length > 0) sentence = parts(sentence, " (also named: ", joinList(missing), ")");
  const fact = alone ? null : factAbout(world, event);
  if (fact === null) return parts(sentence, ".");
  const both = parts(sentence, ". ", fact, ".");
  return plain(both).length > LONGEST ? parts(sentence, ".") : both;
}

/** The sentence of `describeEvent` as plain text. */
export const describePlain = (world: World, event: HistoryEvent, alone = false): string =>
  plain(describeEvent(world, event, alone));
