import { describe, expect, it } from "vitest";
import {
  NO_PAGES,
  back,
  canGoBack,
  canGoForward,
  close,
  forward,
  openPage,
  visit,
} from "../../src/ui/pages/page-history.js";

const realm = { kind: "realm", id: 1 } as const;
const city = { kind: "settlement", id: 4 } as const;
const people = { kind: "people", id: 2 } as const;

describe("page history", () => {
  it("opens pages one after another and goes back and forward through them", () => {
    expect(openPage(NO_PAGES)).toBeNull();
    let h = visit(NO_PAGES, city);
    expect(openPage(h)).toEqual(city);
    expect(canGoBack(h)).toBe(false);
    h = visit(h, realm);
    expect(canGoBack(h)).toBe(true);
    h = back(h);
    expect(openPage(h)).toEqual(city);
    expect(canGoForward(h)).toBe(true);
    expect(openPage(forward(h))).toEqual(realm);
    // At the ends the history stays where it is.
    expect(back(back(h))).toEqual(back(h));
    expect(forward(forward(h))).toEqual(forward(h));
  });

  it("drops the pages ahead when a new one is opened after going back, and ignores the open page", () => {
    let h = visit(visit(NO_PAGES, city), realm);
    h = back(h);
    h = visit(h, people);
    expect(h.stack).toEqual([city, people]);
    expect(canGoForward(h)).toBe(false);
    expect(visit(h, people)).toBe(h);
  });

  it("forgets everything on close", () => {
    expect(close()).toBe(NO_PAGES);
    expect(openPage(close())).toBeNull();
  });
});
