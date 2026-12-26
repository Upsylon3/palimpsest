import { GENERATOR_VERSION } from "@palimpsest/core";
import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { isInTheMaking } from "../src/saves/kept-world.js";
import { CUTS, FIRST_MAP, pictureFile } from "../src/ui/first-map/first-map.js";

it("the first screen has its pictures, of the world that its seed makes today", () => {
  const files = CUTS.flatMap((cut) => FIRST_MAP.years.map((year) => pictureFile(cut, year)));
  const folder = new URL("../src/ui/first-map/", import.meta.url);
  expect(files.filter((file) => !existsSync(new URL(file, folder)))).toEqual([]);
  // A version in the making changes its worlds again and again: only its release needs new ones.
  if (!isInTheMaking(GENERATOR_VERSION)) {
    expect(FIRST_MAP.version, "run npm run first-map").toBe(GENERATOR_VERSION);
  }
});
