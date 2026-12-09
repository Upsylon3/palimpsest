import type { EntityRef } from "@palimpsest/core";

/** The pages opened one after another, and which of them is open: a browser's back and forward. */
export interface PageHistory {
  stack: readonly EntityRef[];
  /** Index of the open page in `stack`, -1 when none is open. */
  at: number;
}

export const NO_PAGES: PageHistory = { stack: [], at: -1 };

const same = (a: EntityRef, b: EntityRef): boolean => a.kind === b.kind && a.id === b.id;

/** The page that is open, or null. */
export function openPage(h: PageHistory): EntityRef | null {
  return h.stack[h.at] ?? null;
}

/** Opens a page after the current one, dropping any pages that were ahead of it. Opening the open page changes nothing. */
export function visit(h: PageHistory, ref: EntityRef): PageHistory {
  const current = openPage(h);
  if (current !== null && same(current, ref)) return h;
  return { stack: [...h.stack.slice(0, h.at + 1), { kind: ref.kind, id: ref.id }], at: h.at + 1 };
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
