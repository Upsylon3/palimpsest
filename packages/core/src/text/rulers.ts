import type { History, Reign, Society, Trait } from "../history/types";
import { foldName } from "../language/names";

/** The epithet rules (`epithet`), in the order they are tried. */
export const EPITHET_RULES = {
  /** Landmarks finished from works the ruler began. */
  builder: 2,
  /** Provinces taken from others in war during the ruler's reigns. */
  conqueror: 5,
  /** Provinces lost to others in war during the ruler's reigns. */
  unlucky: 5,
  /** Years of the ruler's longest reign. */
  old: 40,
} as const;

/** The traits that give an epithet, in the order they are tried, and the epithet each gives. */
const TRAIT_EPITHETS: readonly (readonly [Trait, string])[] = [
  ["brave", "the Bold"],
  ["pious", "the Pious"],
  ["just", "the Just"],
  ["generous", "the Generous"],
  ["diligent", "the Wise"],
];

/** `n` (1 to 3999) in Roman numerals. */
export function roman(n: number): string {
  const steps: readonly (readonly [number, string])[] = [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let out = "";
  let left = Math.floor(n);
  for (const [value, letters] of steps) {
    while (left >= value) {
      out += letters;
      left -= value;
    }
  }
  return out;
}

/** Per history, the regnal number of each reign, worked out once. */
const numbers = new WeakMap<History, Int32Array>();

function numbersOf(society: Pick<Society, "history" | "names">): Int32Array {
  const history = society.history;
  let out = numbers.get(history);
  if (out !== undefined) return out;
  out = new Int32Array(history.reigns.length);
  const byRealm = new Map<number, Reign[]>();
  for (const r of history.reigns) {
    const list = byRealm.get(r.realm);
    if (list === undefined) byRealm.set(r.realm, [r]);
    else list.push(r);
  }
  for (const reigns of byRealm.values()) {
    reigns.sort((a, b) => a.start - b.start || a.id - b.id);
    // Each ruler's number in the realm: one more than the earlier rulers of that name.
    // Two peoples can have a given name of the same letters: the letters are what count.
    const given = (r: Reign): string =>
      foldName(society.names[history.characters[r.ruler]?.nameId ?? -1]?.text ?? "");
    const rulers = new Map<number, number>();
    const seen = new Map<string, number>();
    for (const r of reigns) {
      if (rulers.has(r.ruler)) continue;
      const name = given(r);
      const n = (seen.get(name) ?? 0) + 1;
      seen.set(name, n);
      rulers.set(r.ruler, n);
    }
    for (const r of reigns) {
      // A name only one ruler of the realm ever bore has no number.
      out[r.id] = seen.get(given(r))! > 1 ? rulers.get(r.ruler)! : 0;
    }
  }
  numbers.set(history, out);
  return out;
}

/**
 * The regnal number of `reign`: one more than the realm's earlier rulers with the same given name
 * (the same letters; a ruler who reigns again keeps the first number), 0 when no other ruler of
 * the realm's whole history bore that name.
 */
export function regnalNumber(society: Pick<Society, "history" | "names">, reign: Reign): number {
  return numbersOf(society)[reign.id] ?? 0;
}

/** Per history, the provinces each ruler took and lost in war, worked out once. */
const conquests = new WeakMap<History, { took: Map<number, number>; lost: Map<number, number> }>();

function conquestsOf(history: History): { took: Map<number, number>; lost: Map<number, number> } {
  const known = conquests.get(history);
  if (known !== undefined) return known;
  const took = new Map<number, number>();
  const lost = new Map<number, number>();
  const byRealm = new Map<number, Reign[]>();
  for (const r of history.reigns) {
    const list = byRealm.get(r.realm);
    if (list === undefined) byRealm.set(r.realm, [r]);
    else list.push(r);
  }
  // In a year one reign ends and the next begins, the one that began latest is in force.
  const rulerOf = (realm: number, year: number): number => {
    let ruler = -1;
    let since = -Infinity;
    for (const r of byRealm.get(realm) ?? []) {
      if (r.start <= year && (r.end < 0 || r.end >= year) && r.start >= since) {
        [ruler, since] = [r.ruler, r.start];
      }
    }
    return ruler;
  };
  const add = (map: Map<number, number>, ruler: number): void => {
    if (ruler >= 0) map.set(ruler, (map.get(ruler) ?? 0) + 1);
  };
  for (const e of history.events) {
    if (e.type !== "province-conquered") continue;
    for (const effect of e.effects) {
      if (effect.kind !== "owner") continue;
      add(took, rulerOf(effect.realm, e.year));
      for (const realm of e.realms) {
        if (realm !== effect.realm) add(lost, rulerOf(realm, e.year));
      }
    }
  }
  const out = { took, lost };
  conquests.set(history, out);
  return out;
}

/**
 * A ruler's epithet, first match: "the Builder" when 2 or more landmarks begun under them were
 * finished, "the Conqueror" for 5 or more provinces taken in war during their reigns, "the
 * Unlucky" for 5 or more lost, "the Old" for a reign of 40 years or more, else from the first of
 * their traits that gives one (brave "the Bold", pious "the Pious", just "the Just", generous "the
 * Generous", diligent "the Wise"). Null for no epithet and for someone who never reigned.
 */
export function epithet(history: History, character: number): string | null {
  let known = epithets.get(history);
  if (known === undefined) epithets.set(history, (known = new Map()));
  const cached = known.get(character);
  if (cached !== undefined) return cached;
  const word = epithetOf(history, character);
  known.set(character, word);
  return word;
}

/** Per history, the epithets worked out so far. */
const epithets = new WeakMap<History, Map<number, string | null>>();

/** Per history, the reigns of each ruler and the landmarks finished from works each began. */
const rulerWorks = new WeakMap<
  History,
  { reigns: Map<number, Reign[]>; built: Map<number, number> }
>();

function worksOf(history: History): { reigns: Map<number, Reign[]>; built: Map<number, number> } {
  let out = rulerWorks.get(history);
  if (out !== undefined) return out;
  const reigns = new Map<number, Reign[]>();
  for (const r of history.reigns) {
    const list = reigns.get(r.ruler);
    if (list === undefined) reigns.set(r.ruler, [r]);
    else list.push(r);
  }
  const built = new Map<number, number>();
  for (const l of history.landmarks) {
    if (l.built >= 0) built.set(l.builderCharacter, (built.get(l.builderCharacter) ?? 0) + 1);
  }
  out = { reigns, built };
  rulerWorks.set(history, out);
  return out;
}

function epithetOf(history: History, character: number): string | null {
  const c = history.characters[character];
  if (c === undefined) return null;
  const works = worksOf(history);
  const reigns = works.reigns.get(character) ?? [];
  if (reigns.length === 0) return null;
  if ((works.built.get(character) ?? 0) >= EPITHET_RULES.builder) return "the Builder";
  const { took, lost } = conquestsOf(history);
  if ((took.get(character) ?? 0) >= EPITHET_RULES.conqueror) return "the Conqueror";
  if ((lost.get(character) ?? 0) >= EPITHET_RULES.unlucky) return "the Unlucky";
  const longest = Math.max(...reigns.map((r) => (r.end < 0 ? history.years : r.end) - r.start));
  if (longest >= EPITHET_RULES.old) return "the Old";
  for (const [trait, word] of TRAIT_EPITHETS) if (c.traits.includes(trait)) return word;
  return null;
}
