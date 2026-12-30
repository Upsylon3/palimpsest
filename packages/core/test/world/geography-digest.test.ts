import { describe, expect, it } from "vitest";
import { geographyDigest } from "../../src/world/digest";
import { generateWorld } from "../../src/world/generate";
import { resolveSettings } from "../../src/world/settings";

/**
 * The same land in the same climate never changes after milestone 1: later milestones add layers
 * on top of it, and since 1.1.0 a seed only draws them from wider ranges. So what it drew until
 * then is given here. This value was captured at milestone 1 and is never edited, like the one of
 * standard det-0 in sweep.test.ts.
 */
describe("geography digest", () => {
  it("is unchanged for tiny 'palimpsest-golden' where it used to lie", () => {
    const asked = { seed: "palimpsest-golden", size: "tiny" } as const;
    const { landFraction, latitudeCenter, rain } = resolveSettings(asked, "0.5.0");
    expect(geographyDigest(generateWorld({ ...asked, landFraction, latitudeCenter, rain }))).toBe(
      "5e677261dc9e319900ba10eeb08abcc4",
    );
  });
});

/** So does the land of a planet, from 2.0.0 on. Until then it may still change. */
describe("geography digest of a planet", () => {
  it("is unchanged for tiny 'p0'", () => {
    const planet = generateWorld({ seed: "p0", size: "tiny-planet", historyYears: 100 });
    expect(geographyDigest(planet)).toBe("424a378772410439151e6d1af47a9494");
  });
});

/** The milestone 1 settings. Later versions may add fields; these must keep their values. */
const SETTINGS: Record<string, object> = {
  a: {
    seed: "a",
    size: "standard",
    width: 5000,
    height: 3200,
    spacing: 15,
    landFraction: 0.3296850854344666,
    latitudeCenter: 52.98655543476343,
    latitudeSpan: 23.27425142005086,
    plateCount: 16,
    continentalShare: 0.33388030882924796,
    maxPeak: 5339.936746982858,
    maxDepth: 5242.692766245455,
  },
  b: {
    seed: "b",
    size: "standard",
    width: 5000,
    height: 3200,
    spacing: 15,
    landFraction: 0.3739847159315832,
    latitudeCenter: 48.26602220069617,
    latitudeSpan: 30.773787126876414,
    plateCount: 24,
    continentalShare: 0.34062072690576317,
    maxPeak: 4431.731114978902,
    maxDepth: 5533.490428701043,
  },
  palimpsest: {
    seed: "palimpsest",
    size: "standard",
    width: 5000,
    height: 3200,
    spacing: 15,
    landFraction: 0.4018427669419907,
    latitudeCenter: 50.545568969100714,
    latitudeSpan: 31.171439424157143,
    plateCount: 23,
    continentalShare: 0.3214275084901601,
    maxPeak: 5671.759846387431,
    maxDepth: 5970.482501201332,
  },
  "det-0": {
    seed: "det-0",
    size: "standard",
    width: 5000,
    height: 3200,
    spacing: 15,
    landFraction: 0.3769317279523239,
    latitudeCenter: 39.7935484116897,
    latitudeSpan: 22.25632588006556,
    plateCount: 20,
    continentalShare: 0.3126354104839265,
    maxPeak: 4895.092091988772,
    maxDepth: 5236.912443768233,
  },
  "palimpsest-golden": {
    seed: "palimpsest-golden",
    size: "standard",
    width: 5000,
    height: 3200,
    spacing: 15,
    landFraction: 0.35243749686982484,
    latitudeCenter: 35.76321144588292,
    latitudeSpan: 29.813219098374248,
    plateCount: 19,
    continentalShare: 0.44941601357422767,
    maxPeak: 3565.093477605842,
    maxDepth: 4146.249916870147,
  },
};

describe("resolved settings", () => {
  it("keeps the milestone 1 values for every seed", () => {
    for (const seed of Object.keys(SETTINGS)) {
      expect(resolveSettings({ seed, size: "standard" }, "0.5.0")).toMatchObject(SETTINGS[seed]!);
    }
  });
});
