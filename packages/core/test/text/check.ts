import type { History, HistoryEvent } from "../../src/history/types";
import { describeEvent } from "../../src/text/describe";
import { isYearPart } from "../../src/text/entity";
import { inWords, nth, plainText, years } from "../../src/text/parts";
import type { World } from "../../src/world/types";

const SIZES = ["village", "town", "city"];

/** What the log says of an event by the time it happens, counted anew from the events before it. */
class Recount {
  private readonly past: HistoryEvent[] = [];
  private readonly owner = new Map<number, number>();
  private readonly size = new Map<number, { role: number; since: number }>();
  /** The wars in which a province changed hands, before the event or after it. */
  private readonly costly: ReadonlySet<number>;

  constructor(private readonly history: History) {
    this.costly = new Set(history.events.of("province-conquered").map((e) => e.wars[0]!));
  }

  /** What sentences may add to `e`: what each way to say it claims, and what the log has. */
  claims(e: HistoryEvent): [claim: RegExp, truth: string | boolean][] {
    const pair = (x: HistoryEvent): string => [...x.realms].sort((a, b) => a - b).join();
    const alike = (same: (x: HistoryEvent) => boolean): number =>
      this.past.filter((x) => x.type === e.type && x.year > e.year - 100 && same(x)).length;
    const here = alike((x) => x.province === e.province);
    const between = alike((x) => pair(x) === pair(e));
    const against = alike((x) => x.realms[0] === e.realms[0]);
    const size = this.size.get(e.settlements[0]!);
    const was = SIZES[size?.role ?? 0]!;
    const since = size?.since ?? this.history.settlements[e.settlements[0]!]?.founded ?? 0;
    const lands = [...this.owner.values()].filter((r) => r === e.realms[1]).length;
    return [
      [/the (\S+) battle there in a century/, nth(here + 1)],
      [/the (\S+) time in a century that armies met/, nth(here + 1)],
      [/(\S+) battles? had been fought there/, inWords(here)],
      [/their (\S+) war in a century/, nth(between + 1)],
      [/had fought (\S+) wars? in the hundred/, inWords(between)],
      [/the (\S+) marriage between the two realms/, nth(between + 1)],
      [/had made (\S+) match(?:es)? in the hundred/, inWords(between)],
      [/the (\S+) revolt against it/, nth(against + 1)],
      [/had faced (\S+) revolts? in the hundred/, inWords(against)],
      [/It had been a (village|town|city) (?:for|since)/, was],
      [/It had been a (?:village|town|city) for (?:only )?(.+)\.$/, years(e.year - since)],
      [/It had been a (?:village|town|city) since (?:Year )?(\d+)\.$/, String(since)],
      [/It was the loser's last province/, lands === 1],
      [/No province changed hands|Neither side took a province/, !this.costly.has(e.wars[0]!)],
    ];
  }

  add(e: HistoryEvent): void {
    this.past.push(e);
    for (const x of e.effects) {
      if (x.kind === "owner") this.owner.set(x.province, x.realm);
      if (x.kind === "settlement-role")
        this.size.set(x.settlement, { role: x.role, since: e.year });
    }
  }
}

/** What the sentences of a world's events get wrong, and the facts they add, by their first words. */
export function readSentences(world: World): { problems: string[]; added: Set<string> } {
  const problems: string[] = [];
  const added = new Set<string>();
  const log = new Recount(world.society.history);
  for (const e of world.society.history.events) {
    const parts = describeEvent(world, e);
    const text = plainText(parts);
    const places = parts.filter(
      (p) => typeof p !== "string" && !isYearPart(p) && p.ref.kind === "province",
    );
    if (new Set(places.map((p) => plainText(p))).size > 3) problems.push(`many places: ${text}`);
    if (parts.some((p) => isYearPart(p) && p.year > e.year)) problems.push(`the future: ${text}`);
    const alone = plainText(describeEvent(world, e, true));
    if (alone !== text) {
      added.add(
        text
          .slice(alone.length + 1)
          .split(" ")
          .slice(0, 4)
          .join(" "),
      );
      for (const [claim, truth] of log.claims(e)) {
        const said = claim.exec(text.slice(alone.length));
        if (said !== null && truth !== true && said[1]?.toLowerCase() !== truth)
          problems.push(`${truth}: ${text}`);
      }
    }
    log.add(e);
  }
  return { problems, added };
}
