import type { EntityRef } from "@palimpsest/core";

/**
 * A page in the history, and the year it sets when Back or Forward comes to it: null for a page
 * visited (the year stays as it is), a year for either side of a jump to a year.
 */
export interface PageStop {
  ref: EntityRef;
  year: number | null;
}

/** The pages opened one after another, and which of them is open: a browser's back and forward. */
export interface PageHistory {
  stack: readonly PageStop[];
  /** Index of the open page in `stack`, -1 when none is open. */
  at: number;
}

export const NO_PAGES: PageHistory = { stack: [], at: -1 };

const same = (a: EntityRef, b: EntityRef): boolean => a.kind === b.kind && a.id === b.id;

/** The page that is open, or null. */
export function openPage(h: PageHistory): EntityRef | null {
  return h.stack[h.at]?.ref ?? null;
}

/** The year the open stop sets, or null when it sets none. */
export function stopYear(h: PageHistory): number | null {
  return h.stack[h.at]?.year ?? null;
}

/** Opens a page after the current one, dropping any pages that were ahead of it. Opening the open page changes nothing. */
export function visit(h: PageHistory, ref: EntityRef): PageHistory {
  const current = openPage(h);
  if (current !== null && same(current, ref)) return h;
  const stop = { ref: { kind: ref.kind, id: ref.id }, year: null };
  return { stack: [...h.stack.slice(0, h.at + 1), stop], at: h.at + 1 };
}

/**
 * Records a jump from one year to another while a page is open: the open stop keeps `from`, and a
 * new stop with the same page holds `to`, so Back returns to the year jumped from. Any pages ahead
 * are dropped. With no page open, or no change of year, the history is unchanged.
 */
export function jumpYear(h: PageHistory, from: number, to: number): PageHistory {
  const ref = openPage(h);
  if (ref === null || from === to) return h;
  return {
    stack: [...h.stack.slice(0, h.at), { ref, year: from }, { ref, year: to }],
    at: h.at + 1,
  };
}

export const canGoBack = (h: PageHistory): boolean => h.at > 0;
export const canGoForward = (h: PageHistory): boolean => h.at >= 0 && h.at < h.stack.length - 1;

export function back(h: PageHistory): PageHistory {
  return canGoBack(h) ? { stack: h.stack, at: h.at - 1 } : h;
}

export function forward(h: PageHistory): PageHistory {
  return canGoForward(h) ? { stack: h.stack, at: h.at + 1 } : h;
}

/** Closing forgets every page: the panel opens afresh next time. */
export function close(): PageHistory {
  return NO_PAGES;
}
