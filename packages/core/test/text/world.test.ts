import { describe, expect, it } from "vitest";
import { stateAt } from "../../src/history/state";
import { climateOf, worldLead } from "../../src/text/world";
import { generateWorld } from "../../src/world/generate";

describe("worldLead", () => {
  const lead = (latitudeCenter: number, rain: number): string => {
    const world = generateWorld({ seed: "lead", size: "tiny", latitudeCenter, rain });
    return worldLead(world, stateAt(world.society.history, 400));
  };

  it("tells a dry world of herders from a wet one of farmers", () => {
    const [dry, wet] = [lead(20, 0.3), lead(20, 1)];
    expect(dry).toMatch(/^A (hot|warm) and dry world\. Herders hold \d+% of the settled land/);
    expect(wet).toMatch(/^A (hot|warm) (and wet )?world\. Farmers hold \d+% of the settled land/);
  });

  it("knows a cold world, and one that nobody has settled", () => {
    const world = generateWorld({ seed: "lead", size: "tiny", latitudeCenter: 60, rain: 1 });
    expect(climateOf(world)).toMatch(/^cold/);
    const nobody = new Int32Array(world.provinces.provinces.length).fill(-1);
    expect(worldLead(world, { provincePeople: nobody })).toMatch(/^A cold( and \w+)? world\.$/);
  });
});
