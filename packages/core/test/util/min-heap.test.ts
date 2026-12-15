import { describe, expect, it } from "vitest";
import { MinHeap } from "../../src/util/min-heap";
import { createStreams } from "../../src/rng/streams";

describe("MinHeap", () => {
  it("pops entries by key, then by value", () => {
    const rng = createStreams("heap")("t");
    const heap = new MinHeap(500);
    const items: [number, number][] = [];
    for (let i = 0; i < 500; i++) items.push([rng.int(0, 20), rng.int(0, 1000)]);
    for (const [k, v] of items) heap.push(k, v);
    const sorted = [...items].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [k, v] of sorted) {
      expect([heap.peekKey(), heap.peekValue()]).toEqual([k, v]);
      heap.pop();
    }
    expect(heap.size).toBe(0);
  });

  it("throws past its capacity and can be cleared", () => {
    const heap = new MinHeap(1);
    heap.push(1, 1);
    expect(() => heap.push(2, 2)).toThrow(RangeError);
    heap.clear();
    expect(heap.size).toBe(0);
  });

  it("pop on empty throws", () => {
    const heap = new MinHeap(2);
    expect(() => heap.pop()).toThrow(new RangeError("empty heap"));
    expect(() => heap.peekKey()).toThrow(new RangeError("empty heap"));
    expect(() => heap.peekValue()).toThrow(new RangeError("empty heap"));
    heap.push(1, 1);
    heap.pop();
    expect(() => heap.pop()).toThrow(RangeError);
  });
});
