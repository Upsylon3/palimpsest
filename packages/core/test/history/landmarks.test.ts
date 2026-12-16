import { beforeAll, describe, expect, it } from "vitest";
import { landOf } from "../../src/history/innovations";
import { LANDMARK_STATE, sackChance } from "../../src/history/landmarks";
import { stateAt } from "../../src/history/state";
import type { History } from "../../src/history/types";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";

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
      const b = h.events[battle.event]!;
      expect(b.type).toBe("battle");
      expect(b.province).toBe(e.province);
      expect(b.year).toBe(e.year);
    }
  });
});
