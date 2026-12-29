import { describe, expect, it } from "vitest";
import {
  SAVE_FORMAT,
  SaveError,
  decodeWorld,
  encodeWorld,
  piecesOf,
  type SaveProblem,
} from "../../src/save/record";
import { worldDigest } from "../../src/world/digest";
import { generateWorld } from "../../src/world/generate";

const world = generateWorld({ seed: "save “é” 🌍", size: "tiny" });

describe("a world's record", () => {
  it("gives the same world back, down to the last value", () => {
    const back = decodeWorld(encodeWorld(world));
    expect(back).toStrictEqual(world);
    expect(worldDigest(back)).toBe(worldDigest(world));
  });

  it("comes in pieces of at most 1 MB, so that it need not stand beside the world as a whole", () => {
    // Longer than two pieces: one ends in the middle of it.
    const large = { ...world, long: Float64Array.from({ length: 300_000 }, (_, i) => i / 7) };
    const pieces = [...piecesOf(large)];
    expect(pieces.length).toBeGreaterThan(2);
    expect(Math.max(...pieces.map((piece) => piece.length))).toBeLessThanOrEqual(2 ** 20);
    expect(decodeWorld(Buffer.concat(pieces))).toStrictEqual(large);
  });

  it("is refused when it is cut short, altered or of another format, and says which", () => {
    const record = encodeWorld(world);
    const problemOf = (bytes: Uint8Array): SaveProblem | null => {
      try {
        decodeWorld(bytes);
        return null;
      } catch (error) {
        if (error instanceof SaveError) return error.problem;
        throw error;
      }
    };
    expect(problemOf(record.subarray(0, 5))).toBe("damaged");
    expect(problemOf(record.subarray(0, record.length - 100))).toBe("damaged");
    const altered = record.slice();
    altered[8] = 0;
    expect(problemOf(altered)).toBe("damaged");
    const of = (format: number): Uint8Array => {
      const other = record.slice();
      new DataView(other.buffer).setUint32(0, format, true);
      return other;
    };
    expect(problemOf(of(SAVE_FORMAT + 1))).toBe("newer");
    expect(problemOf(of(SAVE_FORMAT - 1))).toBe("older");
  });
});
