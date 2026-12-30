import { expect, it } from "vitest";
import { joinedParts, partsOf } from "../../src/saves/parts.js";

it("cuts a long record into parts that a browser stores, and joins them again", () => {
  const record = Uint8Array.from({ length: 25 }, (_, i) => i).buffer;
  const parts = partsOf(record, 10);
  expect(parts.map((part) => part.byteLength)).toEqual([10, 10, 5]);
  expect(new Uint8Array(joinedParts(parts))).toEqual(new Uint8Array(record));
  expect(partsOf(record, 25)).toEqual([record]);
});
