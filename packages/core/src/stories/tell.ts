import { capitalise } from "../text/capitalise";
import { isYearPart, type EntityKind, type SentencePart } from "../text/entity";
import { parts } from "../text/parts";
import type { World } from "../world/types";
import { BASELINE, type Baseline } from "./baseline";
import { chronicleOf } from "./chronicle";
import { closing } from "./closing";
import { detectorOf } from "./find";
import { Teller, sentence, type Naming } from "./teller";
import type { Finding, Story } from "./types";

/** A story's title, for its first finding: "Ashford, taken fourteen times". */
export function storyTitle(world: World, story: Story): string {
  const [lead] = story.findings;
  const title = detectorOf(lead!).title(new Teller(chronicleOf(world)), lead!);
  const text = parts(title).map((p) => (typeof p === "string" ? p : p.text));
  return capitalise(text.join(""));
}

/** How a finding is told: by itself, after another, or on the page of its subject. */
interface Telling {
  /** What its subject is called: by its name, unless what comes before has named it. */
  as?: Naming;
  /** What was told right before, which it need not repeat. */
  last?: Finding | undefined;
  /** The year the reader looks at the world: the present when not given. */
  now?: number;
}

/** A finding in one to three sentences. */
export function tellFinding(
  world: World,
  finding: Finding,
  { as = "name", last, now }: Telling = {},
): SentencePart[] {
  const t = new Teller(chronicleOf(world), now);
  const told = t.told(finding.subject, finding.to, as, last);
  return sentence(detectorOf(finding).tell(t, finding, told));
}

/**
 * Whether `f` comes before the `lead` of its story: it was over by then, or began with it and was
 * over sooner, or began earlier and is about the same others, like the revolt that began a rivalry.
 */
function leadsUp(f: Finding, lead: Finding): boolean {
  if (f.from === lead.from) return f.to < lead.to;
  if (f.from > lead.from) return false;
  const shared = f.others.some((o) => lead.others.some((x) => x.kind === o.kind && x.id === o.id));
  return f.to <= lead.from || shared;
}

/**
 * A story in two to four sentences or so: what led up to what it is told for, that itself, whatever
 * else is unusual about its subject, and what became of it.
 */
export function tellStory(world: World, story: Story): SentencePart[][] {
  const [lead, ...others] = story.findings as [Finding, ...Finding[]];
  const inOrder = [...others].sort((a, b) => a.from - b.from);
  const before = inOrder.filter((f) => leadsUp(f, lead));
  const after = inOrder.filter((f) => !before.includes(f));
  const { kind, id } = story.subject;
  /** Whether "the realm" can only be the subject: it was named last, and no other after it. */
  let clear = false;
  const told = [...before, lead, ...after].map((f, i, all) => {
    const text = tellFinding(world, f, { as: clear ? "noun" : "name", last: all[i - 1] });
    const named = text.flatMap((p) =>
      typeof p !== "string" && !isYearPart(p) && p.ref.kind === kind ? [p.ref.id] : [],
    );
    clear = named.every((x) => x === id) && (clear || named.length > 0);
    return text;
  });
  const end = closing(chronicleOf(world), story, clear);
  return end === null ? told : [...told, end];
}

const LIKE: Partial<Record<EntityKind, string>> = {
  settlement: "a place",
  realm: "a realm",
  character: "a ruler",
  dynasty: "a house",
  people: "a people",
  religion: "a faith",
  war: "a war",
  epidemic: "a plague",
  landmark: "a landmark",
  innovation: "an idea",
  volcano: "a volcano",
  book: "a book",
  treasure: "a treasure",
  road: "a road",
};

/** The numbers "about 1 world in N" is rounded to. */
const ROUND = [3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200, 250, 500];

/** How rare a story is: "About 1 world in 30 has a place like it." */
export function rarityLine(story: Story, baseline: Baseline = BASELINE): string {
  const lead = story.findings[0]!;
  const like = detectorOf(lead).like ?? LIKE[lead.subject.kind] ?? "a story";
  if (lead.worlds <= 0) return `None of ${baseline.worlds} other worlds has ${like} like it.`;
  const n = 1 / lead.worlds;
  const near = ROUND.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
  return `About 1 world in ${near} has ${like} like it.`;
}
