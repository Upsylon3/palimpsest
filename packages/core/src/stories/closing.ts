import type { YearState } from "../history/state";
import { displayName, type SentencePart } from "../text/entity";
import { roughly, type Piece } from "../text/parts";
import { countAt, idAt, type Chronicle } from "./chronicle";
import { detectorOf } from "./find";
import { Teller, counted, provinces, sentence } from "./teller";
import type { Story, StoryFamily } from "./types";

/** Stories about who sat on a throne end with who sits there today, not with the realm's size. */
const THRONES: readonly StoryFamily[] = ["thrones", "rulers"];

/** Something told of the last years needs no word on today. */
const LATELY = 50;

/**
 * What became of a story's subject, in one sentence; null when the findings have told it. With
 * `clear`, "it" can only be the subject: the story has named no other of its kind.
 */
export function closing(
  c: Chronicle,
  { subject, findings }: Story,
  clear: boolean,
): SentencePart[] | null {
  if (findings.some((f) => detectorOf(f).ends === true)) return null;
  const t = new Teller(c);
  const h = c.history;
  const { id } = subject;
  const now = c.years;
  const current = findings.some((f) => f.to > now - LATELY);
  const today = h.snapshots.at(-1)!;
  switch (subject.kind) {
    case "settlement": {
      const { abandoned } = h.settlements[id]!;
      if (abandoned >= 0)
        return sentence(clear ? "it" : t.place(id), " was abandoned in ", t.year(abandoned));
      if (findings.some((f) => f.to > now - LATELY && detectorOf(f).topic === "town-size"))
        return null;
      const name = displayName(c.world, subject, now);
      if (findings.every((f) => displayName(c.world, subject, f.to) === name))
        return sentence("today ", clear ? "it" : t.place(id), " is ", townIn(t, id, today));
      const old = clear ? "it" : `the ${t.townWord(id)}`;
      return sentence("today ", old, " is called ", t.place(id), ", ", townIn(t, id, today));
    }
    case "realm": {
      const throne = THRONES.includes(findings[0]!.family);
      const lord = findings.some((f) => f.detector === "realm.vassals");
      return realmClosing(t, id, clear ? "it" : t.realm(id), { throne, current, lord });
    }
    case "dynasty": {
      const { extinct } = h.dynasties[id]!;
      const family = clear ? "the family" : t.house(id);
      if (extinct >= 0) return sentence(family, " died out in ", t.year(extinct));
      const thrones = h.reigns.filter((r) => r.end < 0 && r.dynasty === id).map((r) => r.realm);
      if (thrones.length === 0) return sentence("today ", family, " has no throne");
      const known = findings.flatMap((f) => f.others).filter((o) => o.kind === "realm");
      if (current && thrones.every((r) => known.some((o) => o.id === r))) return null;
      const list = thrones.map((r) => t.realm(r));
      return sentence("today ", family, " rules ", t.list(list, "realm", "realms"));
    }
    case "people": {
      const { ended } = c.world.society.peoples[id]!;
      if (ended >= 0)
        return sentence(
          "by ",
          t.year(ended),
          " there were none of ",
          clear ? "them" : t.people(id),
          " left",
        );
      if (current) return null;
      const lands = provinces(countAt(c.peopleSizes[id]!, now));
      return sentence("today ", clear ? "they" : t.people(id), ` live in ${lands}`);
    }
    case "religion": {
      const { ended } = h.religions[id]!;
      const it = clear ? "it" : t.faith(id);
      if (ended >= 0) return sentence("nobody has followed ", it, " since ", t.year(ended));
      if (current) return null;
      const n = countAt(c.faithSizes[id]!, now);
      return sentence(`today ${provinces(n)} ${n === 1 ? "follows" : "follow"} `, it);
    }
    case "treasure": {
      const { stays, ended } = h.treasures[id]!;
      const { settlement, until } = stays.at(-1)!;
      const it = clear ? "it" : t.name("treasure", id);
      if (ended >= 0)
        return sentence("in ", t.year(until), " ", it, " was destroyed at ", t.place(settlement));
      if (until >= 0) return sentence("nobody has seen ", it, " since ", t.year(until));
      const owner = today.provinceOwner[h.settlements[settlement]!.province]!;
      const where = owner < 0 ? "" : [" in ", t.realm(owner)];
      return sentence("today ", it, " lies at ", t.place(settlement), where);
    }
    default:
      return null;
  }
}

/** "the capital of the Kingdom of X, with 58,000 people", "a town of 4,500 people in the Y Empire". */
export function townIn(
  t: Teller,
  id: number,
  s: Pick<YearState, "settlementPopulation" | "settlementRole" | "provinceOwner">,
): Piece {
  const { c } = t;
  const people = s.settlementPopulation[id]!;
  const owner = s.provinceOwner[c.history.settlements[id]!.province]!;
  const word = ["village", "town", "city"][s.settlementRole[id]!]!;
  const with_ = `, with ${roughly(people)} people`;
  if (s.settlementPopulation.every((n) => n <= people)) {
    return [`the largest ${word === "city" ? word : "settlement"} in the world`, with_];
  }
  if (owner >= 0 && idAt(c.capitals[owner]!, t.now) === id) {
    return ["the capital of ", t.realm(owner), with_];
  }
  return [`a ${word} of ${roughly(people)} people`, owner < 0 ? "" : [" in ", t.realm(owner)]];
}

/**
 * How a realm ended, or what it is today: its ruler for a story of a throne, otherwise its size,
 * with its vassals for a story of a `lord`.
 */
function realmClosing(
  t: Teller,
  id: number,
  it: Piece,
  { throne, current, lord }: Record<"throne" | "current" | "lord", boolean>,
): SentencePart[] | null {
  const { c } = t;
  const h = c.history;
  const { ended } = h.realms[id]!;
  if (ended < 0) {
    if (throne) {
      const ruler = t.person(c.reigns[id]!.at(-1)!.ruler);
      return sentence("today ", ruler, it === "it" ? " reigns there" : [" reigns over ", it]);
    }
    if (current) return null;
    const vassals = c.overlords.filter((held) => idAt(held, c.years) === id).length;
    const sworn = counted(vassals, "vassal", "vassals");
    const size = provinces(countAt(c.sizes[id]!, c.years));
    return sentence("today ", it, ` has ${size}`, lord ? ` and ${sworn}` : "");
  }
  const fall = h.events.find((e) => e.type === "realm-fell" && e.realms[0] === id);
  const cause = fall?.causes.find((x) => x.kind === "event");
  const by = cause?.kind === "event" ? h.events[cause.event] : undefined;
  const heir = (): Piece => t.realm(by!.realms[0]!, ended);
  if (by?.type === "province-conquered") {
    return sentence("in ", t.year(ended), ", ", heir(), " took the last of ", it);
  }
  if (by?.type === "realm-inherited") {
    return sentence("in ", t.year(ended), ", ", it, " passed by inheritance to ", heir());
  }
  return sentence(it, " fell in ", t.year(ended));
}
