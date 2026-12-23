import { describe, expect, it } from "vitest";
import { SAVE_FORMAT } from "../../src/save/migrations";
import { SaveError, decodeWorld, encodeWorld, type SaveProblem } from "../../src/save/record";
import { worldDigest } from "../../src/world/digest";
import { generateWorld } from "../../src/world/generate";

const world = generateWorld({ seed: "save “é” 🌍", size: "tiny" });

describe("a world's record", () => {
  it("gives the same world back, down to the last value", () => {
    const back = decodeWorld(encodeWorld(world));
    expect(back).toStrictEqual(world);
    expect(worldDigest(back)).toBe(worldDigest(world));
  });

  it("is refused when it is cut short, altered or newer than this code, and says which", () => {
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
    const newer = record.slice();
    new DataView(newer.buffer).setUint32(0, SAVE_FORMAT + 1, true);
    expect(problemOf(newer)).toBe("newer");
  });
});
