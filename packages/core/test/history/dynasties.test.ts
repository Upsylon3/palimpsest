import { beforeAll, describe, expect, it } from "vitest";
import {
  canUsurp,
  eligible,
  heirUnder,
  lawFor,
  usurpChance,
  type Kin,
} from "../../src/history/dynasties";
import { GOVERNMENT } from "../../src/history/realms";
import type { Character, Culture, History, SuccessionLaw, Trait } from "../../src/history/types";
import { ObjectList } from "../../src/list/list";
import { generateWorld } from "../../src/world/generate";

/** A family by hand: each entry is [sex, born, father, mother, traits], all of dynasty 0. */
function family(rows: [Character["sex"], number, number, number, Trait[]?][]): Kin {
  const chars: Character[] = rows.map(([sex, born, father, mother, traits], id) => ({
    id,
    nameId: -1,
    sex,
    born,
    died: -1,
    father,
    mother,
    dynasty: 0,
    people: 0,
    birthProvince: 0,
    traits: traits ?? [],
    roles: ["kin"],
  }));
  return {
    chars: new ObjectList(chars),
    children: (id) =>
      chars
        .filter((c) => c.father === id || c.mother === id)
        .sort((a, b) => a.born - b.born)
        .map((c) => c.id),
    members: (d) => chars.filter((c) => c.dynasty === d && c.died < 0).map((c) => c.id),
  };
}

const culture = (c: Partial<Culture>): Culture => ({
  subsistence: "farming",
  seafaring: 0.3,
  martial: 0.45,
  mercantile: 0.3,
  ...c,
});

describe("laws of succession", () => {
  const laws: [string, Culture, number, number, SuccessionLaw][] = [
    ["a city-state", culture({}), GOVERNMENT.cityState, 0, "elective"],
    ["an empire with 3 vassals", culture({}), GOVERNMENT.empire, 3, "elective"],
    ["an empire with fewer", culture({}), GOVERNMENT.empire, 2, "agnatic-primogeniture"],
    ["a martial chiefdom", culture({ martial: 0.5 }), GOVERNMENT.chiefdom, 0, "agnatic-seniority"],
    ["another chiefdom", culture({ martial: 0.49 }), GOVERNMENT.chiefdom, 0, "elective"],
    [
      "a martial herding kingdom",
      culture({ subsistence: "herding", martial: 0.55 }),
      GOVERNMENT.kingdom,
      0,
      "partible",
    ],
    [
      "a mercantile kingdom",
      culture({ mercantile: 0.55 }),
      GOVERNMENT.kingdom,
      0,
      "male-preference",
    ],
    [
      "a peaceful farming kingdom",
      culture({ martial: 0.34 }),
      GOVERNMENT.kingdom,
      0,
      "male-preference",
    ],
    [
      "any other kingdom",
      culture({ subsistence: "fishing", martial: 0.34 }),
      GOVERNMENT.kingdom,
      0,
      "agnatic-primogeniture",
    ],
  ];
  it("lawFor gives each kind of realm its law", () => {
    for (const [who, c, government, vassals, law] of laws) {
      expect(lawFor(c, government as 0 | 1 | 2 | 3, vassals), who).toBe(law);
    }
  });

  it("divides a warlike farming kingdom that rules from horse country", () => {
    const c = culture({ subsistence: "farming", martial: 0.6 });
    expect(lawFor(c, GOVERNMENT.kingdom, 0, true)).toBe("partible");
    expect(lawFor(c, GOVERNMENT.kingdom, 0, false)).toBe("agnatic-primogeniture");
    expect(lawFor(culture({ martial: 0.5 }), GOVERNMENT.kingdom, 0, true)).not.toBe("partible");
  });
});

describe("heirs", () => {
  const year = 100;
  const noDraw = (): number => 0;

  it("heir under agnatic-primogeniture is the eldest son's line", () => {
    const kin = family([
      ["male", 40, -1, -1], // 0: the late ruler
      ["female", 58, 0, -1], // 1: his eldest child, a daughter
      ["male", 60, 0, -1], // 2: the eldest son, dead
      ["male", 62, 0, -1], // 3: the second son
      ["male", 80, 2, -1], // 4: the eldest son's son
    ]);
    (kin.chars.get(2) as Character).died = 95;
    expect(heirUnder("agnatic-primogeniture", 0, kin, year, noDraw)).toBe(4);
    (kin.chars.get(4) as Character).died = 99;
    expect(heirUnder("agnatic-primogeniture", 0, kin, year, noDraw)).toBe(3);
  });

  it("male-preference falls to a daughter when no sons", () => {
    const kin = family([
      ["male", 40, -1, -1],
      ["female", 62, 0, -1],
      ["female", 60, 0, -1],
    ]);
    expect(heirUnder("male-preference", 0, kin, year, noDraw)).toBe(2);
    expect(heirUnder("agnatic-primogeniture", 0, kin, year, noDraw)).toBe(-1);
  });

  it("elective picks the best score among eligible adults", () => {
    const kin = family([
      ["male", 30, -1, -1], // the late ruler
      ["male", 60, 0, -1, ["idle", "brave"]], // 40: 1.2 + 0.3 - 0.5 = 1.0
      ["female", 66, 0, -1, ["diligent", "just"]], // 34: 1.02 + 1.0 = 2.02
      ["male", 50, 0, -1, []], // 50: 1.5
      ["male", 90, 3, -1, ["diligent", "just"]], // 10: a minor, not eligible
    ]);
    expect(heirUnder("elective", 0, kin, year, noDraw)).toBe(2);
    expect(eligible("elective", kin.chars.get(4)!, 0, 0, year)).toBe(false);
  });
});

describe("usurpation", () => {
  const person = (
    born: number,
    traits: Trait[],
    roles: Character["roles"] = ["kin"],
  ): Character => ({
    id: 0,
    nameId: -1,
    sex: "male",
    born,
    died: -1,
    father: -1,
    mother: -1,
    dynasty: 0,
    people: 0,
    birthProvince: 0,
    traits,
    roles,
  });

  it("usurpation needs an adult ambitious candidate", () => {
    expect(canUsurp(person(70, ["ambitious", "brave"]), 100)).toBe(true);
    expect(canUsurp(person(90, ["ambitious", "brave"]), 100)).toBe(false);
    expect(canUsurp(person(70, ["content", "brave"]), 100)).toBe(false);
    expect(canUsurp(person(70, ["ambitious"], ["ruler"]), 100)).toBe(false);
    const factors = { regency: true, badRuler: false, unrestShare: 0, defeat: false };
    expect(usurpChance(person(70, ["ambitious", "brave"]), factors)).toBeCloseTo(0.004 * 3 * 4);
  });
});

describe("dynasties of a simulated world", () => {
  let h: History;
  beforeAll(() => {
    h = generateWorld({ seed: "chars-2", size: "tiny", historyYears: 300 }).society.history;
  });

  it("dynasty-extinct follows the last member's death", () => {
    const extinct = h.dynasties.filter((d) => d.extinct >= 0);
    expect(extinct.length).toBeGreaterThan(0);
    for (const d of extinct) {
      const members = h.characters.filter((c) => c.dynasty === d.id);
      expect(members.every((c) => c.died >= 0)).toBe(true);
      expect(Math.max(...members.map((c) => c.died)), `dynasty ${d.id}`).toBe(d.extinct);
      const event = h.events.find(
        (e) => e.type === "dynasty-extinct" && e.subjects[0]?.id === d.id,
      );
      expect(event?.year).toBe(d.extinct);
    }
  });

  it("every reign's ruler was eligible or the event cites no-heir", () => {
    const reignAt = (realm: number, ruler: number, start: number) =>
      h.reigns.find((r) => r.realm === realm && r.ruler === ruler && r.start === start)!;
    let checked = 0;
    for (const e of h.events) {
      if (e.type !== "succession") continue;
      const codes = e.causes.flatMap((c) => (c.kind === "condition" ? [c] : []));
      if (codes.some((c) => c.code === "no-heir")) continue;
      const law = codes.find((c) => c.code === "law")!;
      const heir = h.characters.get(e.subjects[0]!.id)!;
      const late = h.reigns.find(
        (r) => r.realm === e.realms[0] && r.end === e.year && r.ruler === e.subjects[1]!.id,
      )!;
      const next = reignAt(e.realms[0]!, heir.id, e.year);
      const laws: SuccessionLaw[] = [
        "agnatic-seniority",
        "agnatic-primogeniture",
        "male-preference",
        "partible",
        "elective",
      ];
      expect(
        eligible(laws[law.value]!, heir, next.dynasty, late.dynasty, e.year),
        `event ${e.id}`,
      ).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(5);
  });
});
