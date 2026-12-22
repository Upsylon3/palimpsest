import type { Prng } from "../rng/prng";
import { capitalise } from "../text/capitalise";

export type Tincture = "or" | "argent" | "gules" | "azure" | "vert" | "sable" | "purpure";
export type Ordinary =
  "fess" | "pale" | "bend" | "chevron" | "cross" | "saltire" | "chief" | "bordure";
export type Partition = "plain" | "per-pale" | "per-fess" | "per-bend" | "quarterly";
export type Charge =
  | "mullet"
  | "crescent"
  | "roundel"
  | "annulet"
  | "lozenge"
  | "cross-crosslet"
  | "tower"
  | "key"
  | "stag"
  | "wolf"
  | "bear"
  | "boar"
  | "hawk"
  | "horse"
  | "swan"
  | "fish"
  | "raven"
  | "oak";
export type Difference = "label" | "bordure" | "canton";

/**
 * A coat of arms. `field` holds the two tinctures of a divided field (both the same on a plain
 * one). The ordinary and the charges lie on the field; `chargeCount` is 1 when there is no
 * charge. `difference` marks a cadet branch.
 */
export interface Arms {
  partition: Partition;
  field: [Tincture, Tincture];
  ordinary: Ordinary | null;
  ordinaryTincture: Tincture;
  charge: Charge | null;
  chargeTincture: Tincture;
  chargeCount: 1 | 2 | 3;
  difference: Difference | null;
}

export const METALS: readonly Tincture[] = ["or", "argent"];
export const COLOURS: readonly Tincture[] = ["gules", "azure", "vert", "sable", "purpure"];
export const TINCTURES: readonly Tincture[] = [...METALS, ...COLOURS];
export const ORDINARIES: readonly Ordinary[] = [
  "fess",
  "pale",
  "bend",
  "chevron",
  "cross",
  "saltire",
  "chief",
  "bordure",
];
export const PARTITIONS: readonly Partition[] = ["per-pale", "per-fess", "per-bend", "quarterly"];
export const CHARGES: readonly Charge[] = [
  "mullet",
  "crescent",
  "roundel",
  "annulet",
  "lozenge",
  "cross-crosslet",
  "tower",
  "key",
  "stag",
  "wolf",
  "bear",
  "boar",
  "hawk",
  "horse",
  "swan",
  "fish",
  "raven",
  "oak",
];
export const DIFFERENCES: readonly Difference[] = ["label", "bordure", "canton"];

/** The charge a concept puns on, for canting arms: the stag of a House named "stag ford". */
export const CANTING: Readonly<Record<string, Charge>> = {
  stag: "stag",
  deer: "stag",
  wolf: "wolf",
  hound: "wolf",
  bear: "bear",
  boar: "boar",
  hawk: "hawk",
  owl: "hawk",
  horse: "horse",
  swan: "swan",
  heron: "swan",
  salmon: "fish",
  eel: "fish",
  raven: "raven",
  crow: "raven",
  oak: "oak",
  tower: "tower",
};

/** How arms are drawn. */
export const ARMS_RULES = {
  plainChance: 0.55,
  ordinaryChance: 0.6,
  chargeChance: 0.7,
  cantingChance: 0.6,
  redraws: 50,
} as const;

const isMetal = (t: Tincture): boolean => METALS.includes(t);

/**
 * The tinctures a charge or ordinary may take on `field`, by the rule of tincture: a metal on a
 * colour and a colour on a metal; on a divided field (a metal and a colour) any tincture of
 * neither half.
 */
export function tincturesOn(
  partition: Partition,
  field: readonly [Tincture, Tincture],
): Tincture[] {
  if (partition === "plain") return [...(isMetal(field[0]) ? COLOURS : METALS)];
  return TINCTURES.filter((t) => t !== field[0] && t !== field[1]);
}

/** The equality key of arms, for uniqueness within a world. */
export function armsKey(a: Arms): string {
  return [
    a.partition,
    a.field.join("/"),
    a.ordinary ?? "-",
    a.ordinary === null ? "-" : a.ordinaryTincture,
    a.charge ?? "-",
    a.charge === null ? "-" : `${a.chargeTincture}x${a.chargeCount}`,
    a.difference ?? "-",
  ].join(" ");
}

/** One draw of arms, before uniqueness. */
function drawOnce(rng: Prng, canting: readonly Charge[]): Arms {
  const plain = rng.chance(ARMS_RULES.plainChance);
  const partition: Partition = plain ? "plain" : rng.pick(PARTITIONS);
  const first = rng.pick(TINCTURES);
  const second = plain ? first : rng.pick(isMetal(first) ? COLOURS : METALS);
  const field: [Tincture, Tincture] = [first, second];
  const allowed = tincturesOn(partition, field);

  const ordinary = rng.chance(ARMS_RULES.ordinaryChance) ? rng.pick(ORDINARIES) : null;
  const ordinaryTincture = rng.pick(allowed);
  const hasCharge = ordinary === null || rng.chance(ARMS_RULES.chargeChance);
  let charge: Charge | null = null;
  if (hasCharge) {
    charge =
      canting.length > 0 && rng.chance(ARMS_RULES.cantingChance)
        ? rng.pick(canting)
        : rng.pick(CHARGES);
  }
  const chargeTincture = rng.pick(allowed);
  let chargeCount: 1 | 2 | 3 = 1;
  if (charge !== null) {
    chargeCount = ordinary === null ? (rng.chance(0.6) ? 1 : 3) : rng.chance(0.5) ? 2 : 3;
  }
  return {
    partition,
    field,
    ordinary,
    ordinaryTincture,
    charge,
    chargeTincture,
    chargeCount,
    difference: null,
  };
}

/**
 * New arms, unlike any in `taken` (`armsKey`s). The field is plain with chance 0.55, else
 * divided into a metal and a colour; an ordinary comes with chance 0.6, and a charge with chance
 * 0.7, or always when there is no ordinary. A charge cants on one of the concepts (`CANTING`)
 * with chance 0.6 when one does. After 50 redraws that are all taken, the charge count of the
 * last draw changes until it is free.
 */
export function drawArms(
  rng: Prng,
  cantingConcepts: readonly string[],
  taken: ReadonlySet<string>,
): Arms {
  const canting = cantingConcepts
    .map((c) => CANTING[c])
    .filter((c): c is Charge => c !== undefined);
  let arms = drawOnce(rng, canting);
  for (let i = 1; i < ARMS_RULES.redraws && taken.has(armsKey(arms)); i++) {
    arms = drawOnce(rng, canting);
  }
  while (taken.has(armsKey(arms))) {
    if (arms.charge === null) arms = { ...arms, charge: rng.pick(CHARGES) };
    else if (arms.chargeCount < 3) {
      arms = { ...arms, chargeCount: (arms.chargeCount + 1) as 2 | 3 };
    } else arms = drawOnce(rng, canting);
  }
  return arms;
}

/**
 * A cadet branch's arms: the senior arms with one difference (a label, a bordure or a canton,
 * none the senior has), the first free in `taken`, else fresh arms.
 */
export function cadetArms(senior: Arms, rng: Prng, taken: ReadonlySet<string>): Arms {
  const choices = DIFFERENCES.filter((d) => d !== senior.difference);
  const start = rng.int(0, choices.length - 1);
  for (let i = 0; i < choices.length; i++) {
    const arms = { ...senior, difference: choices[(start + i) % choices.length]! };
    if (!taken.has(armsKey(arms))) return arms;
  }
  return drawArms(rng, senior.charge === null ? [] : [senior.charge], taken);
}

const PLURALS: Partial<Record<Charge, string>> = {
  "cross-crosslet": "crosses-crosslet",
  wolf: "wolves",
  fish: "fish",
};
const NUMBER_WORDS = ["", "a", "two", "three"];

function chargePhrase(a: Arms): string {
  const charge = a.charge!;
  const noun = a.chargeCount === 1 ? charge : (PLURALS[charge] ?? `${charge}s`);
  const count = a.chargeCount === 1 && /^[aeiou]/.test(charge) ? "an" : NUMBER_WORDS[a.chargeCount];
  return `${count} ${noun} ${a.chargeTincture}`;
}

const PARTITION_WORDS: Record<Partition, string> = {
  plain: "",
  "per-pale": "Per pale",
  "per-fess": "Per fess",
  "per-bend": "Per bend",
  quarterly: "Quarterly",
};

/**
 * The blazon of arms, in the usual order: the field, then the ordinary with the charges around it
 * ("a fess sable between three mullets argent"), or the charges before a chief or bordure, then
 * the difference. "Azure, a stag argent"; "Per pale or and gules, a fess sable between three
 * mullets argent".
 */
export function blazon(a: Arms): string {
  const field =
    a.partition === "plain"
      ? capitalise(a.field[0])
      : `${PARTITION_WORDS[a.partition]} ${a.field[0]} and ${a.field[1]}`;
  const ordinary = a.ordinary === null ? null : `a ${a.ordinary} ${a.ordinaryTincture}`;
  const charges = a.charge === null ? null : chargePhrase(a);
  let body: string;
  if (ordinary === null) body = charges ?? "";
  else if (charges === null) body = ordinary;
  else if (a.ordinary === "chief" || a.ordinary === "bordure") body = `${charges}, ${ordinary}`;
  else body = `${ordinary} between ${charges}`;
  const difference = a.difference === null ? "" : `, differenced by a ${a.difference}`;
  return body === "" ? `${field}${difference}` : `${field}, ${body}${difference}`;
}
