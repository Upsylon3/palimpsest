import { beforeAll, describe, expect, it } from "vitest";
import { checkHistoryInvariants } from "../../src/history/invariants";
import { HIRE_RULES } from "../../src/history/soldiers";
import type { Cause, HistoryEvent } from "../../src/history/types";
import type { Way } from "../../src/peoples/ways";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";

/** Small worlds with much land, where hill peoples live beside others; two lie in the cold. */
let hills: World[];
let cold: World[];
beforeAll(() => {
  hills = ["clans-2", "clans-8", "clans-11"].map((seed) =>
    generateWorld({ seed, size: "tiny", landFraction: 0.65, historyYears: 2000 }),
  );
  cold = ["frost-46", "frost-58"].map((seed) =>
    generateWorld({
      seed,
      size: "tiny",
      landFraction: 0.6,
      historyYears: 1200,
      latitudeCenter: 58,
      latitudeSpan: 10,
      rain: 1,
    }),
  );
}, 60_000);

const ofType = (w: World, type: HistoryEvent["type"]): HistoryEvent[] =>
  w.society.history.events.filter((e) => e.type === type);
const wayOf = (w: World, realm: number): Way =>
  w.society.peoples[w.society.history.realms[realm]!.people]!.culture.subsistence;
const caused = (e: HistoryEvent): number[] =>
  e.causes.flatMap((c: Cause) => (c.kind === "event" ? [c.event] : []));

describe("hills and cold woods", () => {
  it("hired soldiers come from the hills to the weaker side, and rob it when it cannot pay", () => {
    let hired = 0;
    let robbed = 0;
    for (const w of hills) {
      expect(checkHistoryInvariants(w)).toEqual([]);
      const { events, wars } = w.society.history;
      for (const e of ofType(w, "soldiers-hired")) {
        hired++;
        const [hirer, soldiers] = e.realms as [number, number];
        const war = wars[e.wars[0]!]!;
        expect([war.attacker, war.defender]).toContain(hirer);
        expect(wayOf(w, soldiers)).toBe("hills");
        const weaker = e.causes.find((c) => c.kind === "condition");
        expect(weaker).toMatchObject({ code: "strength-advantage", realm: hirer });
        const ratio = weaker!.kind === "condition" ? weaker!.value : 0;
        expect(ratio).toBeGreaterThanOrEqual(HIRE_RULES.weaker[0]);
        expect(ratio).toBeLessThanOrEqual(HIRE_RULES.weaker[1]);
      }
      for (const raid of ofType(w, "raid")) {
        const hiring = events.get(caused(raid)[0] ?? -1);
        if (hiring?.type !== "soldiers-hired") continue;
        robbed++;
        expect(raid.realms).toEqual([hiring.realms[1], hiring.realms[0]]);
        expect(wars[hiring.wars[0]!]!.ended).toBeLessThanOrEqual(raid.year);
      }
    }
    expect(hired).toBeGreaterThan(5);
    expect(robbed).toBeGreaterThan(0);
  });

  it("clans feud within one province of a hill people, for a reason", () => {
    let feuds = 0;
    for (const w of hills) {
      const { settlements } = w.society.history;
      for (const e of ofType(w, "feud")) {
        feuds++;
        const [one, other] = e.settlements as [number, number];
        expect(one).not.toBe(other);
        expect([settlements[one]!.province, settlements[other]!.province]).toEqual([
          e.province,
          e.province,
        ]);
        expect(w.society.peoples[e.peoples[0]!]!.culture.subsistence).toBe("hills");
        expect(e.causes.length).toBeGreaterThan(0);
      }
    }
    expect(feuds).toBeGreaterThan(5);
  });

  it("a people of the woods loses a province at a time, pays as a vassal and sells furs", () => {
    let won = 0;
    let sworn = 0;
    for (const world of cold) {
      const { wars, routes, events } = world.society.history;
      const wronged = wars.filter((w) => wayOf(world, w.defender) === "forest");
      for (const w of wronged) expect(w.goal.length).toBe(1);
      const lost = new Set(wronged.filter((w) => w.outcome === "attacker").map((w) => w.id));
      won += lost.size;
      sworn += ofType(world, "vassal-sworn").filter((e) =>
        caused(e).some(
          (id) => events.get(id)!.type === "peace" && lost.has(events.get(id)!.wars[0]!),
        ),
      ).length;
      expect(routes.some((r) => r.cargo.some((c) => c.goods.includes("furs")))).toBe(true);
    }
    expect(won).toBeGreaterThan(5);
    expect(sworn).toBeGreaterThan(won / 3);
  });
});
