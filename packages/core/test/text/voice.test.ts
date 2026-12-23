import { describe, expect, it } from "vitest";
import { wordingOrder } from "../../src/text/voice";

/** How often each of `n` wordings comes first in the world of `seed`, as shares over many events. */
function shares(seed: string, n: number, events = 600): number[] {
  const uses = new Array<number>(n).fill(0);
  for (let id = 0; id < events; id++) uses[wordingOrder(seed, "battle", id, n)[0]!]! += 1 / events;
  return uses;
}

describe("the voice of a world", () => {
  it("keeps to about a third of the wordings of a kind, uses the others too, and differs by seed", () => {
    const favourites = new Set<string>();
    for (let s = 0; s < 30; s++) {
      const uses = shares(`voice-${s}`, 6);
      const top = uses.map((share, i) => ({ share, i })).sort((a, b) => b.share - a.share);
      const kept = top.slice(0, 2);
      expect(kept[0]!.share + kept[1]!.share, `voice-${s}`).toBeGreaterThan(0.7);
      expect(top.at(-1)!.share, `voice-${s}`).toBeGreaterThan(0);
      favourites.add(
        kept
          .map((x) => x.i)
          .sort()
          .join(),
      );
    }
    // Of the 15 pairs of six, thirty worlds have at least ten.
    expect(favourites.size).toBeGreaterThanOrEqual(10);
  });
});
