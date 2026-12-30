import { describe, expect, it } from "vitest";
import { createRoundMesh } from "../../src/geometry/round-mesh";
import { firstCircles, haveMet, meet } from "../../src/history/circles";
import { INNOVATION, type InnovationId } from "../../src/history/innovations";
import { createSimState, type SimContext } from "../../src/history/simulate";
import { shipFor } from "../../src/history/voyages";
import type { ProvinceMap } from "../../src/provinces/provinces";
import { createStreams } from "../../src/rng/streams";
import type { Geography } from "../../src/world/types";

/** One province of each of the `threeLands`. */
const [WEST, EAST, FAR] = [0, 2, 4];

/** Three lands on a small planet, of two provinces each, with straits between them or wide seas. */
function threeLands(sea: "straits" | "wide seas"): Pick<SimContext, "state"> {
  const rows = (lists: number[][]): [start: Int32Array, list: Int32Array] => {
    const start = new Int32Array(lists.length + 1);
    lists.forEach((l, i) => (start[i + 1] = start[i]! + l.length));
    return [start, Int32Array.from(lists.flat())];
  };
  const [adjacencyStart, adjacency] = rows([[1], [0], [3], [2], [5], [4]]);
  const [seaLinkStart, seaLinks] = rows(
    sea === "straits" ? [[2], [], [0, 4], [], [2], []] : [[], [], [], [], [], []],
  );
  const provinces: ProvinceMap = {
    provinceOf: new Int32Array(0),
    provinces: [],
    adjacencyStart,
    adjacency,
    borderKm: new Float32Array(adjacency.length).fill(50),
    seaLinkStart,
    seaLinks,
    seaKm: new Float32Array(seaLinks.length).fill(100),
  };
  const mesh = createRoundMesh({ radius: 637, spacing: 200 }, createStreams("lands")("mesh"));
  const geography = { mesh } as unknown as Geography;
  return { state: createSimState(6, firstCircles({ geography, provinces })) };
}

describe("lands on a planet", () => {
  it("stay apart until a ship arrives, then let goods pass at once and marriages a century later", () => {
    const ctx = threeLands("wide seas");
    expect(haveMet(ctx, WEST, WEST + 1, "marriage", 1)).toBe(true);
    expect(haveMet(ctx, WEST, EAST, "goods", 700)).toBe(false);
    meet(ctx, WEST, EAST, 700);
    expect(haveMet(ctx, WEST, EAST, "goods", 700)).toBe(true);
    expect(haveMet(ctx, WEST, EAST, "marriage", 799)).toBe(false);
    expect(haveMet(ctx, WEST, EAST, "marriage", 800)).toBe(true);
    // Who meets one land meets all that it knows, from that year on.
    meet(ctx, EAST, FAR, 900);
    expect(haveMet(ctx, WEST, FAR, "goods", 899)).toBe(false);
    expect(haveMet(ctx, WEST, FAR, "goods", 900)).toBe(true);
    expect(haveMet(ctx, WEST, FAR, "marriage", 900)).toBe(false);
    expect(haveMet(ctx, WEST, EAST, "marriage", 900)).toBe(true);
  });

  it("know each other from the start where a strait is all that lies between them", () => {
    expect(haveMet(threeLands("straits"), WEST, FAR, "marriage", 1)).toBe(true);
  });

  it("were found thanks to what those who sailed knew, never to what others did", () => {
    const sailorsWith = (...known: InnovationId[]): SimContext =>
      ({
        state: {
          peopleCulture: [],
          realmInnovations: [known.reduce((bits, i) => bits | (1 << INNOVATION[i]), 0)],
        },
        society: {
          peoples: [{ culture: { subsistence: "farming", seafaring: 0.4 } }],
          history: { realms: [{ people: 0 }] },
        },
        world: { geography: { mesh: { kind: "round" } }, settings: { size: "planet" } },
      }) as unknown as SimContext;
    expect(shipFor(sailorsWith("compass"), 0, 1200)).toBe("compass");
    expect(shipFor(sailorsWith("compass", "astrolabe", "carrack"), 0, 2500)).toBe("astrolabe");
    expect(shipFor(sailorsWith("compass", "carrack"), 0, 2500)).toBe("carrack");
  });
});
