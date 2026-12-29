import { describe, expect, it } from "vitest";
import { foldName } from "../../src/language/names";
import { epithet, regnalNumber, roman } from "../../src/text/rulers";
import type { Character, History, HistoryEvent } from "../../src/history/types";
import { ObjectList } from "../../src/list/list";
import { generateWorld } from "../../src/world/generate";
import { LooseEvents } from "../editable";

describe("rulers' names", () => {
  it("regnal numbers count same-name rulers per realm", () => {
    const society = generateWorld({ seed: "a", size: "tiny", historyYears: 1500 }).society;
    const h = society.history;
    let numbered = 0;
    const byRealm = new Map<number, typeof h.reigns>();
    for (const r of h.reigns) byRealm.set(r.realm, [...(byRealm.get(r.realm) ?? []), r]);
    for (const reigns of byRealm.values()) {
      const ordered = [...reigns].sort((a, b) => a.start - b.start || a.id - b.id);
      const name = (r: (typeof ordered)[number]) =>
        foldName(society.names[h.characters.get(r.ruler)!.nameId]!.text);
      for (const r of ordered) {
        const rulers = [...new Set(ordered.filter((o) => name(o) === name(r)).map((o) => o.ruler))];
        // A name only one ruler bore has no number; otherwise the rulers count 1, 2, 3 in order.
        const want = rulers.length === 1 ? 0 : rulers.indexOf(r.ruler) + 1;
        expect(regnalNumber(society, r), `reign ${r.id}`).toBe(want);
        if (want > 0) numbered++;
      }
    }
    expect(numbered).toBeGreaterThan(0);
    expect([1, 2, 4, 9, 14, 40].map(roman)).toEqual(["I", "II", "IV", "IX", "XIV", "XL"]);
  });

  it("epithet order", () => {
    // Character 0 builds, conquers, reigns long and is brave; each later one lacks the rules
    // before it, so each shows the next rule in the order.
    const characters = [0, 1, 2, 3, 4, 5].map((id): Character => ({
      id,
      nameId: 0,
      sex: "male",
      born: 0,
      died: -1,
      father: -1,
      mother: -1,
      dynasty: -1,
      people: 0,
      birthProvince: 0,
      traits: id === 4 ? ["content", "pious"] : ["brave", "pious"],
      roles: ["ruler"],
    }));
    const reign = (id: number, realm: number, ruler: number, start: number, end: number) => ({
      id,
      realm,
      ruler,
      start,
      end,
      how: "founding",
      out: "",
      regent: -1,
      regencyEnd: -1,
      dynasty: -1,
    });
    // Rulers 0-3 reign 50 years over realms 0-3, ruler 4 ten years, ruler 5 never.
    const reigns = [0, 1, 2, 3].map((i) => reign(i, i, i, 100, 150));
    reigns.push(reign(4, 4, 4, 100, 110));
    const landmark = (id: number) => ({ id, builderCharacter: 0, built: 120 });
    // Realm 0 takes 5 provinces from realm 9 under ruler 0; realm 1 takes 5 from realm 2.
    const conquest = (id: number, winner: number, loser: number) =>
      ({
        id,
        year: 130,
        type: "province-conquered",
        realms: [winner, loser],
        effects: [{ kind: "owner", province: id, realm: winner }],
      }) as unknown as HistoryEvent;
    const events = [0, 1, 2, 3, 4].flatMap((i) => [
      conquest(2 * i, 0, 9),
      conquest(2 * i + 1, 1, 2),
    ]);
    const h = {
      years: 200,
      characters: new ObjectList(characters),
      reigns,
      landmarks: [landmark(0), landmark(1)],
      events: new LooseEvents(events),
    } as unknown as History;
    expect([0, 1, 2, 3, 4, 5].map((c) => epithet(h, c))).toEqual([
      "the Builder",
      "the Conqueror",
      "the Unlucky",
      "the Old",
      "the Pious",
      null,
    ]);
  });
});
