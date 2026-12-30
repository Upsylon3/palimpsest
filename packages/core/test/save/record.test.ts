import { describe, expect, it } from "vitest";
import type { RoundMeshData } from "../../src/geometry/mesh";
import {
  OLDEST_FORMAT,
  SAVE_FORMAT,
  SaveError,
  decodeWorld,
  encode,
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

  it("gives a planet back, though the record holds only the sites of its cells", () => {
    const planet = generateWorld({ seed: "p0", size: "tiny-planet" });
    const record = encodeWorld(planet);
    expect(worldDigest(decodeWorld(record))).toBe(worldDigest(planet));
    // The neighbours of the cells and their corners all follow from the sites.
    const { neighborList, corner, cornerX, cornerY, cornerZ } = planet.geography
      .mesh as RoundMeshData;
    const left = [neighborList, corner, cornerX, cornerY, cornerZ];
    const bytes = left.reduce((sum, { byteLength }) => sum + byteLength, 0);
    expect(record.length).toBeLessThan(encode(planet, SAVE_FORMAT).length - bytes);
  });

  it("comes 1 MB at a time, in the same place, so that packing a world takes no more", () => {
    // Longer than two pieces: one ends in the middle of it.
    const large = { ...world, long: Float64Array.from({ length: 300_000 }, (_, i) => i / 7) };
    const places = new Set<ArrayBuffer>();
    const pieces = Array.from(piecesOf(large), (piece) => {
      places.add(piece.buffer);
      return piece.slice();
    });
    expect(pieces.length).toBeGreaterThan(2);
    expect([...places].map((place) => place.byteLength)).toEqual([2 ** 20]);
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
    expect(problemOf(encode({}, SAVE_FORMAT))).toBe("damaged");
    const of = (format: number): Uint8Array => {
      const other = record.slice();
      new DataView(other.buffer).setUint32(0, format, true);
      return other;
    };
    expect(problemOf(of(SAVE_FORMAT + 1))).toBe("newer");
    expect(problemOf(of(OLDEST_FORMAT))).toBeNull();
    expect(problemOf(of(OLDEST_FORMAT - 1))).toBe("older");
  });
});
