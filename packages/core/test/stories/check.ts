import type { HistoryEvent } from "../../src/history/types";
import { chronicleOf } from "../../src/stories/chronicle";
import { DETECTORS } from "../../src/stories/detectors";
import { findStories, TOUR } from "../../src/stories/find";
import { storyTitle, tellFinding, tellStory } from "../../src/stories/tell";
import type { Finding } from "../../src/stories/types";
import { displayName, isYearPart, type EntityRef, type SentencePart } from "../../src/text/entity";
import type { World } from "../../src/world/types";
import { TONE } from "../text/tone";

const same = (a: { kind: string; id: number }, b: EntityRef): boolean =>
  a.kind === b.kind && a.id === b.id;

const textOf = (parts: readonly SentencePart[]): string =>
  parts.map((p) => (typeof p === "string" ? p : p.text)).join("");

/** Whether an event is about an entity, or happened where that entity stands. */
function concerns(world: World, e: HistoryEvent, { kind, id }: EntityRef): boolean {
  if (kind === "realm") return e.realms.includes(id);
  if (kind === "people") return e.peoples.includes(id);
  if (kind === "war") return e.wars.includes(id);
  if (kind === "character" && e.actor === id) return true;
  const lands = [e.province, ...e.provinces];
  if (kind === "province") return lands.includes(id);
  if (kind === "settlement") {
    const { province } = world.society.history.settlements[id]!;
    if (e.settlements.includes(id) || lands.includes(province)) return true;
  }
  return e.subjects.some((s) => same(s, { kind, id }));
}

/** What the stories of a world get wrong, by rule: nothing when all of it holds in the record. */
export function storyProblems(world: World): string[] {
  const { history } = world.society;
  const problems = new Set<string>();
  const check = (holds: boolean, what: string): void => {
    if (!holds) problems.add(what);
  };
  const exists = (ref: EntityRef): boolean => {
    try {
      return ref.id >= 0 && displayName(world, ref, history.years).length > 0;
    } catch {
      return false;
    }
  };
  const reads = (where: string, text: string): void => {
    const slip =
      /\b(?:undefined|NaN|null)\b| {2}| [,.]|\.\.|-\d|\bone (?:provinces|wars|years)\b|\b[Aa] [aeio]/.exec(
        text,
      );
    check(slip === null && !TONE.test(text), `${where} reads "${text}"`);
  };

  for (const d of DETECTORS) {
    for (const raw of d.find(chronicleOf(world))) {
      const events = raw.events.map((id) => history.events.get(id)!);
      const about = [raw.subject, ...raw.others];
      check(about.every(exists), `${d.id}: someone who does not exist`);
      const { from, to, known } = raw;
      check(0 <= from && from <= to && to <= known && known <= history.years, `${d.id}: its years`);
      check(
        events.every((e, i) => i === 0 || events[i - 1]!.id < e.id),
        `${d.id}: events out of order`,
      );
      check(
        events.every((e) => raw.from <= e.year && e.year <= raw.to),
        `${d.id}: events outside its years`,
      );
      check(
        events.every((e) => about.some((ref) => concerns(world, e, ref))),
        `${d.id}: an event about others`,
      );
      if (!about.every(exists)) continue;
      const f: Finding = {
        ...raw,
        detector: d.id,
        family: d.family,
        worlds: 0,
        subjects: 0,
        most: false,
      };
      for (const as of ["name", "noun", "it"] as const) {
        const parts = tellFinding(world, f, { as });
        reads(d.id, textOf(parts));
        for (const p of parts) {
          if (typeof p === "string") continue;
          if (isYearPart(p)) {
            check(p.year <= f.known, `${d.id}: speaks of ${p.year}, known by ${f.known}`);
            continue;
          }
          const known =
            about.some((ref) => same(ref, p.ref)) || events.some((e) => concerns(world, e, p.ref));
          check(known, `${d.id}: names ${p.ref.kind} ${p.text}, who has no part in it`);
        }
      }
    }
  }

  const { tour } = findStories(world);
  const families = tour.map((s) => s.findings[0]!.family);
  const subjects = tour.map((s) => `${s.subject.kind} ${s.subject.id}`);
  check(tour.length <= TOUR.most, "the tour is too long");
  check(new Set(families).size === tour.length, "the tour tells two of a family");
  check(new Set(subjects).size === tour.length, "the tour tells twice of one subject");
  check(
    tour.every((s, i) => i === 0 || tour[i - 1]!.to <= s.to),
    "the tour goes back in time",
  );
  for (const s of tour) {
    check(s.findings[0]!.worlds <= TOUR.worlds, `${s.findings[0]!.detector}: a common story`);
    check(s.from < s.to || s.to === 0, `${s.findings[0]!.detector}: a story of no years`);
    check(s.provinces.length > 0, `${s.findings[0]!.detector}: a story without a place`);
    reads("a title", storyTitle(world, s));
    for (const parts of tellStory(world, s)) reads("a story", textOf(parts));
  }
  return [...problems];
}
