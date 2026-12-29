import { beforeAll, describe, expect, it } from "vitest";
import { asksAt } from "../../src/history/asks";
import { CANAL_RULES, canalCourse } from "../../src/history/canals";
import { landOf } from "../../src/history/innovations";
import { sackChance } from "../../src/history/landmarks";
import { legsIn, roadCourse } from "../../src/history/roads";
import { stateAt } from "../../src/history/state";
import { LANDMARK_STATE, type Ask, type History } from "../../src/history/types";
import { touchesSea } from "../../src/land/land";
import { characterName, landmarkName } from "../../src/text/entity";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { worldsWith } from "../world-with";

/** One standard history (seed `a`, 1 500 years). */
let world: World;
let h: History;
beforeAll(() => {
  world = generateWorld({ seed: "a", size: "standard" });
  h = world.society.history;
}, 120_000);

describe("landmarks on a standard world", () => {
  it("landmark state moves building → standing → damaged → (rebuilt) standing | ruined, and ruined is final", () => {
    const { none, building, standing, damaged, ruined } = LANDMARK_STATE;
    const moves: Record<number, number[]> = {
      [none]: [building],
      [building]: [standing, ruined],
      [standing]: [damaged, ruined],
      [damaged]: [standing, ruined],
      [ruined]: [],
    };
    const state = h.landmarks.map(() => none as number);
    const seen = new Set<string>();
    for (const e of h.events) {
      for (const f of e.effects) {
        if (f.kind !== "landmark") continue;
        const from = state[f.landmark]!;
        expect(moves[from], `landmark ${f.landmark} in ${e.year}`).toContain(f.state);
        seen.add(`${from}>${f.state}`);
        state[f.landmark] = f.state;
      }
    }
    // The whole cycle happens on this world: damage, mending and ruin.
    for (const move of ["1>2", "2>3", "3>2", "3>4"]) expect(seen.has(move), move).toBe(true);
    // stateAt replays the same states.
    const last = stateAt(h, h.years);
    state.forEach((v, i) => expect(last.landmarkState[i], `landmark ${i}`).toBe(v));
  });

  it("a bridge needs a route over a river", () => {
    const river = landOf(world).river;
    const bridges = h.landmarks.filter((l) => l.kind === "bridge");
    expect(bridges.length).toBeGreaterThan(0);
    for (const b of bridges) {
      expect(river[b.province], `bridge ${b.id}`).toBe(1);
      const s = stateAt(h, b.begun);
      const crossed = h.routes.some(
        (r) => s.routeActive[r.id] === 1 && r.provinces.includes(b.province),
      );
      expect(crossed, `bridge ${b.id} in ${b.begun}`).toBe(true);
    }
  });

  it("occupation damages castles more often than temples", () => {
    expect(sackChance("castle")).toBeGreaterThan(sackChance("temple"));
    expect(sackChance("walls")).toBe(sackChance("castle"));
    expect(sackChance("temple")).toBe(sackChance("shrine"));
    // Every sack follows a battle in that province, that year.
    const sacks = h.events.filter(
      (e) =>
        e.type === "landmark-damaged" &&
        e.causes.some((c) => c.kind === "condition" && c.code === "sacked"),
    );
    expect(sacks.length).toBeGreaterThan(0);
    for (const e of sacks) {
      const battle = e.causes.find((c) => c.kind === "event");
      expect(battle?.kind).toBe("event");
      if (battle?.kind !== "event") continue;
      const b = h.events.get(battle.event)!;
      expect(b.type).toBe("battle");
      expect(b.province).toBe(e.province);
      expect(b.year).toBe(e.year);
    }
  });
});

/** What the faith of a realm's court asked in a year. */
function courtAsks(w: World, realm: number, year: number): Ask[] {
  const { history } = w.society;
  return asksAt(history.religions[stateAt(history, year).realmReligion[realm]!]!, year);
}

describe("the works that came later", () => {
  const present = [LANDMARK_STATE.building, LANDMARK_STATE.standing, LANDMARK_STATE.damaged];
  let worlds: World[];
  beforeAll(() => {
    const falls = (type: string) => (w: World) => {
      const { events, landmarks } = w.society.history;
      return events.some((e) => {
        const [cause] = e.causes;
        return (
          e.type === "landmark-ruined" &&
          landmarks[e.subjects[0]!.id]!.kind === "statue" &&
          cause?.kind === "event" &&
          events.get(cause.event)!.type === type
        );
      });
    };
    worlds = worldsWith({ size: "standard" }, ["a", "b"], (all) =>
      [
        ...["province-conquered", "usurpation"].map(falls),
        ...["arena", "observatory", "inn", "dike", "aqueduct", "canal"].map(
          (kind) => (w: World) => w.society.history.landmarks.some((l) => l.kind === kind),
        ),
      ].every((has) => all.some(has)),
    );
  }, 120_000);

  it("begins each where it has a reason to be", () => {
    for (const w of worlds) {
      const { landmarks, roads, characters, events } = w.society.history;
      for (const e of events) {
        if (e.type !== "landmark-begun") continue;
        const l = landmarks[e.subjects[0]!.id]!;
        const then = stateAt(w.society.history, l.begun);
        const why = e.causes[0]!;
        if (l.kind === "observatory") {
          const school = landmarks[why.kind === "condition" ? why.value : -1]!;
          expect([school.kind, school.settlement]).toEqual(["school", l.settlement]);
        } else if (l.kind === "inn") {
          const road = roads[why.kind === "condition" ? why.value : -1]!;
          const { stops } = roadCourse(road, l.begun);
          expect(legsIn(w.society.history, stops, l.begun).flatMap((r) => r.provinces)).toContain(
            l.province,
          );
        } else if (l.kind === "dike") {
          const flood = events.get(why.kind === "event" ? why.event : -1)!;
          expect([flood.type, flood.settlements.includes(l.settlement)]).toEqual(["flood", true]);
          expect(l.begun - flood.year).toBeLessThanOrEqual(50);
        } else if (l.kind === "aqueduct") {
          expect(why).toMatchObject({ kind: "condition", code: "dry-wells" });
          expect(then.settlementRole[l.settlement]).toBe(2);
        } else if (l.kind === "canal") {
          // From water to water, between two lands of its builder that no water joins.
          const { provinceOf } = w.provinces;
          const ends = [l.course[0]!, l.course.at(-1)!];
          const [near, far] = ends.map((cell) => provinceOf[cell]!) as [number, number];
          expect(near).toBe(l.province);
          expect(why).toMatchObject({ kind: "condition", code: "portage", value: far });
          expect([near, far].map((p) => then.provinceOwner[p])).toEqual([l.builder, l.builder]);
          expect(canalCourse(w, near, far)).toEqual(l.course);
          for (const cell of ends)
            expect(
              touchesSea(w.geography, cell) ||
                w.geography.hydrology.discharge[cell]! >= CANAL_RULES.flow,
            ).toBe(true);
        } else if (l.kind === "arena") expect(then.settlementRole[l.settlement]).toBe(2);
        else if (l.kind === "tomb") expect(courtAsks(w, l.builder, l.begun)).not.toContain("birds");
        else if (l.kind === "statue") {
          expect(e.subjects[1]).toEqual({ kind: "character", id: l.builderCharacter });
          expect(landmarkName(w, l.id)).toBe(
            `the Statue of ${characterName(w, l.builderCharacter)}`,
          );
          expect(characters.get(l.builderCharacter)!.born).toBeLessThan(l.begun);
          expect(courtAsks(w, l.builder, l.begun)).not.toContain("no-images");
        }
      }
    }
  });

  it("pulls a statue down with the rule of whoever it shows or for a faith without images, for good", () => {
    for (const w of worlds) {
      const { landmarks, events } = w.society.history;
      for (const e of events) {
        const [cause] = e.causes;
        if (e.type !== "landmark-ruined" || cause?.kind !== "event") continue;
        const l = landmarks[e.subjects[0]!.id]!;
        const { type, year } = events.get(cause.event)!;
        const isForFaith = ["realm-converted", "religion-schism", "council-held"].includes(type);
        if (!isForFaith && !["province-conquered", "revolt", "usurpation"].includes(type)) continue;
        expect([l.kind, year]).toEqual(["statue", e.year]);
        expect(e.realms).toHaveLength(1);
        if (isForFaith) expect(courtAsks(w, e.realms[0]!, year)).toContain("no-images");
        else if (type === "usurpation") expect(e.realms[0]).toBe(l.builder);
        else expect(e.realms[0]).not.toBe(l.builder);
        const last = stateAt(w.society.history, w.society.history.years);
        expect(present).not.toContain(last.landmarkState[l.id]);
      }
    }
  });
});
