import {
  EVENT_LABELS,
  type EntityKind,
  type EntityRef,
  type SentencePart,
  type World,
  type YearState,
} from "@palimpsest/core";
import type { WorldIndex } from "../../worker/index-build.js";
import { keyFacts, lifeOf, reignTitle, STATUS_LABEL, titleOf, type Fact } from "./facts/index.js";
import { plural } from "../text.js";

const plain = (parts: readonly SentencePart[]): string =>
  parts.map((p) => (typeof p === "string" ? p : p.text)).join("");

const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** The count a provinces fact starts with: "12" (a realm, a people), "12, 34,567 people" (a faith). */
function provinces(f: Fact): string {
  const n = Number(/^\d+/.exec(plain(f.value.slice(0, 1)))?.[0] ?? 0);
  return plural(n, "province", "provinces");
}

/** How a fact reads on a card, by its label: what each page's key facts say, cut short. */
const SAYS: Record<string, (f: Fact) => string> = {
  Form: (f) => lower(plain(f.value)),
  Role: (f) => lower(plain(f.value)),
  Kind: (f) => lower(plain(f.value)),
  Provinces: (f) => provinces(f),
  "Provinces held": (f) => provinces(f),
  Capital: (f) => `capital ${plain(f.value)}`,
  Population: (f) => `${plain(f.value)} people`,
  Realm: (f) => plain(f.value),
  People: (f) => plain(f.value),
  Language: (f) => `speaks ${plain(f.value)}`,
  Faith: (f) => plain(f.value),
  House: (f) => plain(f.value),
  Between: (f) => plain(f.value),
};

/** The facts a card gives after the name, by kind, in this order. */
const CARD_FACTS: Partial<Record<EntityKind, readonly string[]>> = {
  realm: ["Form", "Provinces", "Capital"],
  province: ["Realm", "People"],
  settlement: ["Role", "Population", "Realm"],
  people: ["Language", "Provinces held"],
  religion: ["Provinces", "Asks for"],
  dynasty: ["Realm"],
  landmark: ["Kind", "Where"],
  epidemic: ["Kind"],
  route: ["Between"],
  water: ["Kind"],
  treasure: ["Kind", "Lies in", "Belongs to", "Last seen"],
};

/**
 * The one line a hover card says about a thing, as of `state`'s year, parts joined by " · ":
 * "Te the Pious · Emperor of Bomemä since Year 1489 · House Yuke", "Bomemä · empire · 41
 * provinces · capital Nyucoshä", "Year 1491 · conversion". A thing that does not exist in the year
 * says when it begins or ended.
 */
export function cardText(
  world: World,
  index: WorldIndex,
  state: YearState,
  ref: EntityRef,
): string {
  const h = world.society.history;
  const year = state.year;
  if (ref.kind === "event") {
    const e = h.events.get(ref.id);
    return e === undefined ? "" : `Year ${e.year} · ${EVENT_LABELS[e.type]}`;
  }
  const parts = [titleOf(world, ref, year)];
  const facts = keyFacts(world, index, ref, state);
  const status = facts.find((f) => f.label === STATUS_LABEL);
  const life = lifeOf(world, ref, year);
  if (status !== undefined && life.phase !== "alive") {
    // "Not yet founded — founded in Year N" says "founded in Year N"; "Ended in Year N" in small.
    const said = plain(status.value);
    parts.push(lower(said.includes(" — ") ? said.slice(said.indexOf(" — ") + 3) : said));
    return parts.join(" · ");
  }
  if (ref.kind === "character") {
    // The reign under way, then the house.
    let reign = null;
    for (const r of h.reigns) {
      if (r.ruler === ref.id && r.start <= year && (r.end < 0 || r.end > year)) reign = r;
    }
    if (reign !== null)
      parts.push(plain(reignTitle(world, reign, year)).replace(/ \((.*)\)$/, " $1"));
    const house = facts.find((f) => f.label === "House");
    if (house !== undefined) parts.push(plain(house.value));
    return parts.join(" · ");
  }
  if (ref.kind === "war") {
    const w = h.wars[ref.id];
    if (w !== undefined) {
      parts.push(
        `${titleOf(world, { kind: "realm", id: w.attacker }, year)} against ${titleOf(world, { kind: "realm", id: w.defender }, year)}`,
      );
    }
    return parts.join(" · ");
  }
  for (const label of CARD_FACTS[ref.kind] ?? []) {
    const fact = facts.find((f) => f.label === label);
    if (fact === undefined) continue;
    const say = SAYS[label] ?? ((f: Fact) => plain(f.value));
    parts.push(say(fact));
  }
  return parts.join(" · ");
}
