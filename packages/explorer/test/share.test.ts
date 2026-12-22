import { generateWorld } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { decodeView, encodeView, pageExists, type SharedView } from "../src/ui/share.js";

describe("share links", () => {
  it("encode and decode round-trip", () => {
    const views: SharedView[] = [
      { seed: "palimpsest", size: "standard", years: 1500, version: "0.2.0" },
      {
        seed: "a seed & more = odd #1 é",
        size: "tiny",
        years: 400,
        version: "0.3.0-rc.1",
        year: 0,
        page: { kind: "realm", id: 12 },
      },
      { seed: "x", size: "deep", years: 3000, version: "0.2.0", year: 3000 },
    ];
    for (const v of views) expect(decodeView(encodeView(v))).toEqual(v);
    expect(encodeView(views[1]!)).toMatch(
      /^#seed=.+&size=tiny&years=400&v=0\.3\.0-rc\.1&year=0&page=realm%3A12$/,
    );
  });

  it("the view rides in the link", () => {
    const base: SharedView = {
      seed: "palimpsest",
      size: "standard",
      years: 1500,
      version: "0.3.0",
    };
    const faith: SharedView = { ...base, year: 812, view: "faith" };
    expect(encodeView(faith)).toMatch(/&year=812&view=faith$/);
    expect(decodeView(encodeView(faith))).toEqual(faith);
    // The political view is the default: never written, and what a link with no view, or a view
    // this version does not know, opens in (the rest of the link still holds).
    expect(encodeView({ ...base, view: "political" })).not.toContain("view=");
    expect(decodeView(encodeView(base))?.view).toBeUndefined();
    const odd = decodeView(`${encodeView(base)}&view=nonsense`);
    expect(odd).toEqual(base);
  });

  it("rejects out-of-range years and unknown sizes", () => {
    const ok = "seed=s&size=tiny&years=400&v=0.2.0";
    expect(decodeView(`#${ok}`)).not.toBeNull();
    expect(decodeView(ok)).not.toBeNull();
    for (const bad of [
      "",
      "#",
      "#size=tiny&years=400&v=0.2.0",
      "#seed=&size=tiny&years=400&v=0.2.0",
      "#seed=s&size=huge&years=400&v=0.2.0",
      "#seed=s&size=tiny&years=99&v=0.2.0",
      "#seed=s&size=tiny&years=3001&v=0.2.0",
      "#seed=s&size=tiny&years=4e2&v=0.2.0",
      "#seed=s&size=tiny&years=400&v=",
      `#${ok}&year=401`,
      `#${ok}&year=-1`,
      `#${ok}&year=1.5`,
      `#${ok}&page=dragon:1`,
      `#${ok}&page=realm:-1`,
      `#${ok}&page=realm`,
    ]) {
      expect(decodeView(bad), bad).toBeNull();
    }
  });

  it("knows which pages a world has", () => {
    const world = generateWorld({ seed: "share", size: "tiny" });
    const realms = world.society.history.realms.length;
    expect(pageExists(world, { kind: "world", id: 0 })).toBe(true);
    expect(pageExists(world, { kind: "world", id: 1 })).toBe(false);
    expect(pageExists(world, { kind: "realm", id: realms - 1 })).toBe(true);
    expect(pageExists(world, { kind: "realm", id: realms })).toBe(false);
  });
});
