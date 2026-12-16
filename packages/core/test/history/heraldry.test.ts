import { describe, expect, it } from "vitest";
import {
  METALS,
  armsKey,
  blazon,
  cadetArms,
  drawArms,
  type Arms,
} from "../../src/history/heraldry";
import { createStreams } from "../../src/rng/streams";
import { generateWorld } from "../../src/world/generate";

const metal = (t: Arms["field"][number]): boolean => METALS.includes(t);

const arms = (a: Partial<Arms>): Arms => ({
  partition: "plain",
  field: ["azure", "azure"],
  ordinary: null,
  ordinaryTincture: "or",
  charge: null,
  chargeTincture: "or",
  chargeCount: 1,
  difference: null,
  ...a,
});

describe("arms", () => {
  it("rule of tincture holds for 10 000 draws", () => {
    const rng = createStreams("heraldry")("arms");
    const taken = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      const a = drawArms(rng, i % 2 === 0 ? ["stag"] : [], taken);
      const on: Arms["field"][number][] = [];
      if (a.ordinary !== null) on.push(a.ordinaryTincture);
      if (a.charge !== null) on.push(a.chargeTincture);
      expect(on.length).toBeGreaterThan(0);
      if (a.partition === "plain") {
        expect(a.field[0]).toBe(a.field[1]);
        for (const t of on) expect(metal(t)).not.toBe(metal(a.field[0]));
      } else {
        expect(metal(a.field[0])).not.toBe(metal(a.field[1]));
        for (const t of on) expect(a.field).not.toContain(t);
      }
    }
  });

  it("blazon wording", () => {
    expect(blazon(arms({ charge: "stag", chargeTincture: "argent" }))).toBe("Azure, a stag argent");
    expect(
      blazon(
        arms({
          partition: "per-pale",
          field: ["or", "gules"],
          ordinary: "fess",
          ordinaryTincture: "sable",
          charge: "mullet",
          chargeTincture: "argent",
          chargeCount: 3,
        }),
      ),
    ).toBe("Per pale or and gules, a fess sable between three mullets argent");
    expect(
      blazon(
        arms({
          field: ["or", "or"],
          ordinary: "chief",
          ordinaryTincture: "azure",
          charge: "roundel",
          chargeTincture: "gules",
          chargeCount: 3,
        }),
      ),
    ).toBe("Or, three roundels gules, a chief azure");
    expect(
      blazon(arms({ field: ["sable", "sable"], ordinary: "cross", difference: "label" })),
    ).toBe("Sable, a cross or, differenced by a label");
    expect(blazon(arms({ field: ["vert", "vert"], charge: "annulet", chargeCount: 1 }))).toBe(
      "Vert, an annulet or",
    );
  });

  it("cadet arms differ from the senior by one difference", () => {
    const rng = createStreams("heraldry")("cadets");
    const taken = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const senior = drawArms(rng, [], taken);
      taken.add(armsKey(senior));
      const cadet = cadetArms(senior, rng, taken);
      taken.add(armsKey(cadet));
      expect(cadet.difference).not.toBeNull();
      expect({ ...cadet, difference: null }).toEqual({ ...senior, difference: null });
    }
  });

  it.skipIf(process.env.HISTORY_SLOW !== "1")("arms are unique within a standard world", () => {
    const h = generateWorld({ seed: "palimpsest", size: "standard" }).society.history;
    const keys = h.dynasties.map((d) => armsKey(d.arms));
    expect(h.dynasties.length).toBeGreaterThan(20);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
