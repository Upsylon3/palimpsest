import { generateWorld } from "@palimpsest/core";
import { describe, expect, it } from "vitest";
import { styleToOpen } from "../src/ui/kept-style.js";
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
      {
        seed: "x",
        size: "standard",
        years: 300,
        chosen: {
          landFraction: 0.35,
          latitudeCenter: -60,
          latitudeSpan: 5,
          rain: 0.4,
          foundingPeoples: 16,
          turbulence: 0.1,
        },
        version: "0.5.0",
        view: "trade",
        style: "classic",
      },
    ];
    for (const v of views) expect(decodeView(encodeView(v))).toEqual(v);
    expect(encodeView(views[1]!)).toMatch(
      /^#seed=.+&size=tiny&years=400&v=0\.3\.0-rc\.1&year=0&page=realm%3A12$/,
    );
    expect(encodeView(views[3]!)).toContain(
      "&years=300&land=0.35&latitude=-60&span=5&rain=0.4&peoples=16&turbulence=0.1&v=0.5.0",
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

  it("what the wealth view goes by rides in the link, per person when it says none", () => {
    const base: SharedView = { seed: "s", size: "tiny", years: 400, version: "1.4.0" };
    const all: SharedView = { ...base, view: "wealth", wealth: "all" };
    expect(encodeView(all)).toMatch(/&view=wealth&wealth=all$/);
    expect(decodeView(encodeView(all))).toEqual(all);
    expect(encodeView({ ...all, wealth: "person" })).toMatch(/&view=wealth$/);
    expect(encodeView({ ...all, view: "faith" })).toMatch(/&view=faith$/);
  });

  it("the style rides in the link, painted when it says none", () => {
    const base: SharedView = { seed: "s", size: "tiny", years: 400, version: "1.4.0" };
    const classic: SharedView = { ...base, view: "faith", style: "classic" };
    expect(encodeView(classic)).toMatch(/&view=faith&style=classic$/);
    expect(decodeView(encodeView(classic))).toEqual(classic);
    expect(encodeView({ ...base, style: "painted" })).not.toContain("style=");
    // Until 1.3 the painted map was a view: the realms, painted, which is what these open as.
    const old = decodeView(`${encodeView(base)}&view=painted`)!;
    expect(old).toEqual(base);
    expect(styleToOpen(old)).toBe("painted");
    expect(styleToOpen(classic)).toBe("classic");
    // Not from a link, in a browser that keeps nothing (here there is no storage at all).
    expect(styleToOpen(undefined)).toBe("painted");
  });

  it("rejects settings out of range and unknown sizes", () => {
    const ok = "seed=s&size=tiny&years=400&v=0.2.0";
    expect(decodeView(`#${ok}`)).not.toBeNull();
    expect(decodeView(ok)).not.toBeNull();
    for (const bad of [
      "",
      "#",
      "#size=tiny&years=400&v=0.2.0",
      "#seed=&size=tiny&years=400&v=0.2.0",
      "#seed=s&size=huge&years=400&v=0.2.0",
      "#seed=s&size=planet&years=400&v=0.2.0",
      "#seed=s&size=tiny&years=99&v=0.2.0",
      "#seed=s&size=tiny&years=3001&v=0.2.0",
      "#seed=s&size=tiny&years=4e2&v=0.2.0",
      "#seed=s&size=tiny&years=400&v=",
      // Without its setting the link would show another world.
      `#${ok}&land=0.8`,
      `#${ok}&land=much`,
      `#${ok}&peoples=2.5`,
      `#${ok}&latitude=75&span=60`,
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
