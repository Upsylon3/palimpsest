import type { EntityRef } from "@palimpsest/core";

/** Whether two refs name the same thing. */
export const sameRef = (a: EntityRef, b: EntityRef): boolean => a.kind === b.kind && a.id === b.id;

/** A ref as a key: "realm:3", or "" for none. */
export const refKey = (ref: EntityRef | null): string =>
  ref === null ? "" : `${ref.kind}:${ref.id}`;
