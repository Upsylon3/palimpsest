import { beforeAll, describe, expect, it } from "vitest";
import { touchesSea } from "../../src/land/land";
import { seaPorts } from "../../src/history/trade-graph";
import type { HistoryEvent } from "../../src/history/types";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";

/** Small worlds of islands and broken coasts, with peoples that live by the sea. */
let worlds: World[];
beforeAll(() => {
  worlds = ["isle-8", "isle-16", "isle-40"].map((seed) => generateWorld({ seed, size: "tiny" }));
}, 60_000);

const ofType = (w: World, type: HistoryEvent["type"]): HistoryEvent[] =>
  w.society.history.events.filter((e) => e.type === type);

describe("colonies", () => {
  it("lie over the sea from the harbour that sent the ships", () => {
    let colonies = 0;
    for (const w of worlds) {
      const { settlements, events } = w.society.history;
      const land = (p: number): number => w.geography.landmassOf[w.provinces.provinces[p]!.seat]!;
      const { port, clear } = seaPorts(w);
      for (const e of ofType(w, "colony-founded")) {
        colonies++;
        const [town, harbour] = e.settlements.map((s) => settlements[s]!);
        expect(e.provinces).toEqual([town!.province, harbour!.province]);
        expect(town!.founded).toBe(e.year);
        expect(land(town!.province)).not.toBe(land(harbour!.province));
        expect(touchesSea(w.geography, harbour!.cell)).toBe(true);
        expect(port[town!.province]).toBeGreaterThanOrEqual(0);
        expect(clear(harbour!.province, town!.province)).toBe(true);
        const settling = e.causes[0]!;
        expect(settling.kind === "event" && events.get(settling.event)!.type).toBe(
          "province-settled",
        );
        expect(e.effects).toEqual([
          { kind: "owner", province: town!.province, realm: e.realms[0] },
        ]);
      }
    }
    expect(colonies).toBeGreaterThan(5);
  });

  it("remember their mother when they break free", () => {
    let freed = 0;
    for (const w of worlds) {
      const { events, realms } = w.society.history;
      for (const e of ofType(w, "colony-freed")) {
        freed++;
        const first = e.causes[0]!;
        const founding = first.kind === "event" ? events.get(first.event)! : undefined;
        expect(founding?.type).toBe("colony-founded");
        expect(founding?.realms).toEqual(e.realms);
        // Its first town may be gone by then, but a mother that is named is the one that sent it.
        if (e.settlements.length > 1) expect(e.settlements[1]).toBe(founding!.settlements[1]);
        const born = realms.filter((r) =>
          events.get(r.foundingEvent)!.causes.some((c) => c.kind === "event" && c.event === e.id),
        );
        expect(born).toHaveLength(1);
        expect(events.get(born[0]!.foundingEvent)!.provinces).toEqual(e.provinces);
      }
    }
    expect(freed).toBeGreaterThan(1);
  });
});

describe("raids by sea", () => {
  it("come from a people of the sea and strike a coast that lies within a sea link", () => {
    let raids = 0;
    for (const w of worlds) {
      const pm = w.provinces;
      for (const e of ofType(w, "raid")) {
        const from = e.causes.find((c) => c.kind === "condition" && c.code === "raid-by-sea");
        const { subsistence } = w.society.peoples[e.peoples[0]!]!.culture;
        expect(from !== undefined).toBe(subsistence === "fishing");
        if (from?.kind !== "condition") continue;
        raids++;
        const p = from.province;
        const links = pm.seaLinks.subarray(pm.seaLinkStart[p], pm.seaLinkStart[p + 1]);
        expect(links).toContain(e.province);
      }
    }
    expect(raids).toBeGreaterThan(10);
  });
});
