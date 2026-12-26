import type { History } from "./types";

/** One time a ruler sat in another realm's prison, read back from the log. */
export interface Held {
  ruler: number;
  /** The realm whose ruler it was, and the one that held them. */
  realm: number;
  captor: number;
  from: number;
  /** Year they were free or dead, -1 while it lasts. */
  to: number;
  /** The `ruler-captured` event, and the `ruler-freed` one, -1 for a prisoner who died or is held. */
  taken: number;
  freed: number;
  /** Who governed at home meanwhile, in order. */
  regents: { id: number; from: number; to: number }[];
}

const all = new WeakMap<History, readonly Held[]>();

/** Every captivity of a history, in the order they began. */
export function captivities(h: History): readonly Held[] {
  let out = all.get(h);
  if (out !== undefined) return out;
  const byEvent = new Map<number, Held>();
  for (const e of h.events) {
    if (e.type === "ruler-captured") {
      const [ruler, regent] = e.subjects.map((s) => s.id);
      const [realm, captor] = e.realms;
      const from = e.year;
      byEvent.set(e.id, {
        ruler: ruler!,
        realm: realm!,
        captor: captor!,
        from,
        to: -1,
        taken: e.id,
        freed: -1,
        regents: [{ id: regent!, from, to: -1 }],
      });
      continue;
    }
    if (e.type !== "ruler-freed" && e.type !== "regency") continue;
    for (const c of e.causes) {
      const held = c.kind === "event" ? byEvent.get(c.event) : undefined;
      if (held === undefined) continue;
      held.regents.at(-1)!.to = e.year;
      if (e.type === "ruler-freed") {
        held.to = e.year;
        held.freed = e.id;
      } else held.regents.push({ id: e.subjects[2]!.id, from: e.year, to: -1 });
    }
  }
  for (const r of h.reigns) {
    if (r.out !== "captivity") continue;
    for (const held of byEvent.values()) {
      if (held.ruler !== r.ruler || held.realm !== r.realm || held.to >= 0) continue;
      held.to = r.end;
      held.regents.at(-1)!.to = r.end;
    }
  }
  out = [...byEvent.values()];
  all.set(h, out);
  return out;
}

/** The captivity that the ruler of `realm` is in at the end of `year`, undefined for none. */
export const heldFrom = (h: History, realm: number, year: number): Held | undefined =>
  captivities(h).find((x) => x.realm === realm && x.from <= year && (x.to < 0 || x.to > year));
