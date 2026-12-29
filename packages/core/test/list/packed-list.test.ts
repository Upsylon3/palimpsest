import { describe, expect, it } from "vitest";
import { PackedList, pack } from "../../src/list/packed-list";

const RECORDS = [
  {
    id: 0,
    year: -3,
    what: "a",
    ok: true,
    value: 0.1,
    list: [1, -2, 2147483647],
    none: [],
    words: ["bold", "just"],
    inner: { kind: "event", event: 0 },
    many: [
      { kind: "k", n: 1 },
      { kind: "l", realm: 2, share: 0.5 },
    ],
  },
  { id: 1, year: 4, what: "", ok: false, value: -0, list: [], late: undefined, gone: null },
  { id: 2, year: 5, value: 2 ** 40, what: "a" },
];

/** The list as another thread gets it. */
const sent = () => new PackedList<object>(structuredClone(pack(RECORDS)));

describe("a list of records kept as numbers", () => {
  it("gives every record back as it was", () => {
    expect([...sent()]).toStrictEqual(RECORDS);
  });

  it("has nothing at -1 and beyond its end", () => {
    const list = sent();
    expect(list.length).toBe(3);
    for (const i of [-1, 3, 0.5, NaN]) expect(list.get(i)).toBeUndefined();
  });

  it("refuses what it could not give back", () => {
    for (const a of [[[1]], [1, "x"], [0.5], [undefined], () => 1, 1n, new Int32Array(1)])
      expect(() => pack([{ a }])).toThrow(/a cannot be packed/);
  });
});
