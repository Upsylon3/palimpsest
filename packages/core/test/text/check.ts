import type { HistoryEvent } from "../../src/history/types";
import { describeEvent } from "../../src/text/describe";
import { isYearPart } from "../../src/text/entity";
import { nth, plainText, years } from "../../src/text/parts";
import type { World } from "../../src/world/types";

const SIZES = ["village", "town", "city"];

/** What the log says of an event by the time it happens, counted anew from the events before it. */
class Recount {
  private readonly past: HistoryEvent[] = [];
  private readonly owner = new Map<number, number>();
  private readonly size = new Map<number, { role: number; since: number }>();

  /** What sentences may add to `e`, by the first words of each claim, as the log has it. */
  claims(world: World, e: HistoryEvent): [claim: RegExp, truth: string | boolean][] {
    const century = (same: (x: HistoryEvent) => boolean): string =>
      nth(
        this.past.filter((x) => x.type === e.type && x.year > e.year - 100 && same(x)).length + 1,
      );
    const pair = (x: HistoryEvent): string => [...x.realms].sort((a, b) => a - b).join();
    const size = this.size.get(e.settlements[0]!);
    const was = SIZES[size?.role ?? 0]!;
    const { founded } = world.society.history.settlements[e.settlements[0]!] ?? { founded: 0 };
    const lands = [...this.owner.values()].filter((r) => r === e.realms[1]).length;
    const taken = (x: HistoryEvent): boolean =>
      x.type === "province-conquered" && x.wars[0] === e.wars[0];
    return [
      [/the (\S+) battle there in a century/, century((x) => x.province === e.province)],
      [/their (\S+) war in a century/, century((x) => pair(x) === pair(e))],
      [/the (\S+) marriage between the two realms/, century((x) => pair(x) === pair(e))],
      [/the (\S+) revolt against it/, century((x) => x.realms[0] === e.realms[0])],
      [/It had been a (village|town|city) for/, was],
      [
        new RegExp(`It had been a ${was} for (?:only )?(.+)\\.$`),
        years(e.year - (size?.since ?? founded)),
      ],
      [/It was the loser's last province/, lands === 1],
      [/No province changed hands/, !world.society.history.events.some(taken)],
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
  const log = new Recount();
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
      for (const [claim, truth] of log.claims(world, e)) {
        const said = claim.exec(text.slice(alone.length));
        if (said !== null && truth !== true && said[1] !== truth)
          problems.push(`${truth}: ${text}`);
      }
    }
    log.add(e);
  }
  return { problems, added };
}
