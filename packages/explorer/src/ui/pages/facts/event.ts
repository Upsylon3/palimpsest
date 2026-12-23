import { describeCause, describeEvent, type EntityRef, type World } from "@palimpsest/core";
import { STATUS_LABEL, type Fact } from "./common.js";
import { link } from "./names.js";

export function eventFacts(world: World, ref: EntityRef, viewed: number): Fact[] {
  const e = world.society.history.events[ref.id]!;
  const facts: Fact[] = [];
  if (viewed < e.year) {
    facts.push({ label: STATUS_LABEL, value: [`This happens later, in Year ${e.year}.`] });
  }
  facts.push(
    { label: "What", value: describeEvent(world, e) },
    { label: "Year", value: [`Year ${e.year}`] },
  );
  if (e.province >= 0)
    facts.push({ label: "Place", value: [link(world, "province", e.province, e.year)] });
  if (e.causes.length === 0) facts.push({ label: "Because", value: ["No cause is recorded."] });
  for (const cause of e.causes) {
    facts.push({ label: "Because", value: describeCause(world, cause, e.year, e.id) });
  }
  return facts;
}
