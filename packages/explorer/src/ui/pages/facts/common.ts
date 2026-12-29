import {
  yearPart,
  type EntityRef,
  type HistoryEvent,
  type SentencePart,
  type World,
  type YearState,
} from "@palimpsest/core";
import type { WorldIndex } from "../../../worker/index-build.js";
import { capitalise } from "../../text.js";
import { subjectEvents } from "../subject-events.js";

/** One line of a page's key facts: a label and its value, a sentence whose links open pages. */
export interface Fact {
  label: string;
  value: SentencePart[];
  /** The event that made it so, where one did. */
  why?: number | undefined;
}

/** The label of the fact that says an entity does not exist yet or no longer does. */
export const STATUS_LABEL = "Status";

export const ROLE_NAMES = ["Village", "Town", "City"] as const;

/** The most links a list in a fact shows before it says "and N more". */
export const LIST_MAX = 6;

/** Capitalises the start of a fact's value, the start of a cell, whether it is text or a link. */
export function capitaliseValue(value: SentencePart[]): SentencePart[] {
  const first = value[0];
  if (first === undefined) return value;
  const head =
    typeof first === "string" ? capitalise(first) : { ...first, text: capitalise(first.text) };
  return [head, ...value.slice(1)];
}

export const sum = (values: ArrayLike<number>, ids: readonly number[]): number => {
  let total = 0;
  for (const id of ids) total += values[id] ?? 0;
  return total;
};

/** The provinces whose `owner` is `realm` in `state`, ascending. */
export function provincesOf(state: YearState, test: (p: number) => boolean): number[] {
  const out: number[] = [];
  for (let p = 0; p < state.provinceOwner.length; p++) if (test(p)) out.push(p);
  return out;
}

/** "a, b and c". */
export function andList(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]!}`;
}

/** The events of a subject (its row in the index) of one type, up to `year`, in order. */
export function eventsOfType(
  world: World,
  index: WorldIndex,
  ref: EntityRef,
  type: HistoryEvent["type"],
  year: number,
): HistoryEvent[] {
  const events = world.society.history.events;
  return subjectEvents(index, ref)
    .filter((id) => events.type(id) === type && events.year(id) <= year)
    .map((id) => events.get(id)!);
}

/**
 * A span as seen from `year`: "since Year X" while it lasts, "from Year X" ahead, else "Year X to
 * Y", each year a part of its own.
 */
export function yearsText(from: number, end: number, year: number): SentencePart[] {
  if (from <= year && (end < 0 || end > year)) return ["since ", yearPart(from)];
  if (end < 0) return ["from ", yearPart(from)];
  return [yearPart(from), " to ", yearPart(end, String(end))];
}

/** Every "Year N" in the text parts of `value`, made a year part. Links keep their own text. */
export function withYears(value: readonly SentencePart[]): SentencePart[] {
  const out: SentencePart[] = [];
  for (const part of value) {
    if (typeof part !== "string") {
      out.push(part);
      continue;
    }
    let at = 0;
    for (const m of part.matchAll(/\bYear (\d+)/g)) {
      if (m.index > at) out.push(part.slice(at, m.index));
      out.push(yearPart(Number(m[1])));
      at = m.index + m[0].length;
    }
    if (at < part.length) out.push(part.slice(at));
  }
  return out;
}

/** Parts joined by `glue`. */
export function joined(lists: readonly SentencePart[][], glue: string): SentencePart[] {
  return lists.flatMap((list, i) => (i === 0 ? list : [glue, ...list]));
}
