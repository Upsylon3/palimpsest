import type { Effect, World } from "@palimpsest/core";

/** By what was set and of which province, realm, settlement or craft: the events that set it, in order. */
const setters = new WeakMap<World, Map<string, number[]>>();

function settersOf(world: World): Map<string, number[]> {
  let known = setters.get(world);
  if (known !== undefined) return known;
  setters.set(world, (known = new Map()));
  for (const e of world.society.history.events) {
    for (const x of e.effects) {
      const of =
        "province" in x
          ? x.province
          : "realm" in x
            ? x.realm
            : "settlement" in x
              ? x.settlement
              : x.kind === "craft"
                ? x.craft
                : null;
      if (of === null) continue;
      const key = `${x.kind}:${of}`;
      const list = known.get(key);
      if (list === undefined) known.set(key, [e.id]);
      else if (list.at(-1) !== e.id) list.push(e.id);
    }
  }
  return known;
}

/**
 * The event that made something so in `year`: the last one by then that set the owner of province
 * `id`, or the ruler of realm `id`, or began craft `id`. Undefined when no event has.
 */
export function whyOf(
  world: World,
  what: Effect["kind"],
  id: number,
  year: number,
): number | undefined {
  const { events } = world.society.history;
  const all = settersOf(world).get(`${what}:${id}`) ?? [];
  return all.filter((e) => events.get(e)!.year <= year).at(-1);
}
