import type { EntityRef, Snapshot, World } from "@palimpsest/core";

/** A figure over time. */
export interface Series {
  label: string;
  /** What a value counts, plural ("provinces"). */
  unit: string;
  points: Array<{ year: number; value: number }>;
}

/** The sum of `values` over the provinces where `where` holds. */
function sumWhere(values: Float32Array, n: number, where: (p: number) => boolean): number {
  let total = 0;
  for (let p = 0; p < n; p++) if (where(p)) total += values[p]!;
  return total;
}

/** A series of `value` at each snapshot where `alive` holds. */
function sampled(
  snapshots: readonly Snapshot[],
  label: string,
  unit: string,
  alive: (s: Snapshot) => boolean,
  value: (s: Snapshot) => number,
): Series {
  const points: Series["points"] = [];
  for (const s of snapshots) if (alive(s)) points.push({ year: s.year, value: value(s) });
  return { label, unit, points };
}

const known = new WeakMap<World, Map<string, Series[]>>();

/**
 * The figures a page charts over the whole history, sampled at every snapshot (every 50 years
 * and the present, the last) while the subject lives: a realm's provinces and people, a faith's
 * followers (the people of the provinces that hold it), a people's population, and the world's
 * population and number of realms. Other kinds have none. Kept per world and ref.
 */
export function seriesOf(world: World, ref: EntityRef): Series[] {
  let byRef = known.get(world);
  if (byRef === undefined) known.set(world, (byRef = new Map()));
  const key = `${ref.kind}:${ref.id}`;
  let out = byRef.get(key);
  if (out !== undefined) return out;
  const h = world.society.history;
  const snaps = h.snapshots;
  const n = world.provinces.provinces.length;
  const id = ref.id;
  switch (ref.kind) {
    case "realm": {
      const alive = (s: Snapshot): boolean => s.realmAlive[id] === 1;
      out = [
        sampled(snaps, "Provinces", "provinces", alive, (s) => {
          let land = 0;
          for (let p = 0; p < n; p++) if (s.provinceOwner[p] === id) land++;
          return land;
        }),
        sampled(snaps, "People", "people", alive, (s) =>
          sumWhere(s.provincePopulation, n, (p) => s.provinceOwner[p] === id),
        ),
      ];
      break;
    }
    case "religion": {
      const r = h.religions[id];
      out =
        r === undefined
          ? []
          : [
              sampled(
                snaps,
                "Followers",
                "followers",
                (s) => r.founded <= s.year && (r.ended < 0 || s.year <= r.ended),
                (s) => sumWhere(s.provincePopulation, n, (p) => s.provinceReligion[p] === id),
              ),
            ];
      break;
    }
    case "people":
      out = [
        sampled(
          snaps,
          "Population",
          "people",
          (s) => s.peopleAlive[id] === 1,
          (s) => sumWhere(s.provincePopulation, n, (p) => s.provincePeople[p] === id),
        ),
      ];
      break;
    case "world":
      out = [
        sampled(
          snaps,
          "Population",
          "people",
          () => true,
          (s) => sumWhere(s.provincePopulation, n, () => true),
        ),
        sampled(
          snaps,
          "Realms",
          "realms",
          () => true,
          (s) => s.realmAlive.reduce((count, a) => count + a, 0),
        ),
      ];
      break;
    default:
      out = [];
  }
  byRef.set(key, out);
  return out;
}
