import { hashString128 } from "../hash";
import type { HistoryEvent } from "../history/types";
import type { World } from "../world/types";
import { capitalise } from "./capitalise";
import type { EntityKind, EntityRef, SentencePart } from "./entity";
import { joinList, parts } from "./parts";
import { WORDINGS } from "./wordings";
import { Writer } from "./writer";

export type { EntityKind, EntityRef, SentencePart } from "./entity";
export { describeCause } from "./causes";

/**
 * The sentence for an event, built only from the record. The pattern is one of the event type's
 * two or three, picked by the hash of the event id. Every link refers to the event's own place,
 * participants or causes; any participant a pattern leaves out is added at the end, so the
 * sentence always names them all.
 */
export function describeEvent(world: World, event: HistoryEvent): SentencePart[] {
  const choices = WORDINGS[event.type];
  const w = new Writer(world, event);
  const pattern = choices[hashString128(String(event.id))[0] % choices.length]!;
  let sentence = parts(...pattern(w));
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
  return parts(sentence, ".");
}

/** The sentence of `describeEvent` as plain text. */
export function describePlain(world: World, event: HistoryEvent): string {
  return describeEvent(world, event)
    .map((p) => (typeof p === "string" ? p : p.text))
    .join("");
}
