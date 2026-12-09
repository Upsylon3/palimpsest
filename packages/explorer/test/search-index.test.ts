import {
  displayName,
  foldName,
  generateWorld,
  stateAt,
  type EntityKind,
  type World,
} from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { search } from "../src/ui/search-index.js";
import { INDEX_KINDS, buildWorldIndex, type WorldIndex } from "../src/worker/index-build.js";

let world: World;
let index: WorldIndex;
let present: number;

beforeAll(() => {
  world = generateWorld({ seed: "index", size: "tiny" });
  index = buildWorldIndex(world);
  present = world.society.history.years;
});

type Entry = [folded: string, kind: EntityKind, id: number];

/** The real index with its name records replaced by made-up ones that point at real entities. */
function fixture(entries: Entry[]): WorldIndex {
  return {
    ...index,
    names: {
      text: entries.map(([folded]) => folded),
      folded: entries.map(([folded]) => foldName(folded)),
      kind: Uint8Array.from(entries.map(([, kind]) => INDEX_KINDS.indexOf(kind))),
      id: Int32Array.from(entries.map(([, , id]) => id)),
    },
  };
}

describe("search", () => {
  it("finds a name from the middle and from the start, whatever the case and accents", () => {
    const made = fixture([
      ["Velmar", "realm", 0],
      ["Hamsted", "realm", 1],
    ]);
    const sub = search(made, world, "elm", present);
    expect(sub.map((h) => h.ref)).toEqual([{ kind: "realm", id: 0 }]);
    const pre = search(made, world, "VELM", present);
    expect(pre.map((h) => h.ref)).toEqual([{ kind: "realm", id: 0 }]);
    expect(pre[0]!.text).toBe(displayName(world, { kind: "realm", id: 0 }, present));
    const accented = fixture([["Vélmar", "realm", 0]]);
    expect(search(accented, world, "velm", present)).toHaveLength(1);
    expect(search(accented, world, "VÉLM", present)).toHaveLength(1);
  });

  it("finds nothing for an empty or blank query", () => {
    const made = fixture([["Velmar", "realm", 0]]);
    expect(search(made, world, "", present)).toEqual([]);
    expect(search(made, world, "   ", present)).toEqual([]);
  });

  it("ranks a prefix match before a substring match, whatever the kind", () => {
    const made = fixture([
      ["Xvelmar", "realm", 0],
      ["Velmor", "people", 0],
      ["Ovelm", "realm", 1],
      ["Velmish", "settlement", 0],
    ]);
    const hits = search(made, world, "velm", present);
    const refs = hits.map((h) => h.ref);
    expect(refs.slice(0, 2)).toEqual([
      { kind: "settlement", id: 0 },
      { kind: "people", id: 0 },
    ]);
    // Both realms only hold the query; they come last, in either order (by name).
    expect(refs.slice(2).map((r) => r.kind)).toEqual(["realm", "realm"]);
    expect(refs).toHaveLength(4);
  });

  it("orders a match class by realm, then settlements by population, then people, then the rest", () => {
    const h = world.society.history;
    const state = stateAt(h, present);
    const alive = h.settlements
      .filter((s) => state.settlementAlive[s.id] === 1)
      .sort((a, b) => state.settlementPopulation[b.id]! - state.settlementPopulation[a.id]!);
    expect(alive.length).toBeGreaterThan(2);
    const [big, , small] = [alive[0]!, alive[1]!, alive[alive.length - 1]!];
    expect(state.settlementPopulation[big.id]!).toBeGreaterThan(
      state.settlementPopulation[small.id]!,
    );
    const made = fixture([
      ["Rivera", "river", 0],
      ["Rivera", "people", 0],
      ["Rivera", "settlement", small.id],
      ["Rivera", "language", 0],
      ["Rivera", "settlement", big.id],
      ["Rivera", "realm", 0],
    ]);
    const kinds = search(made, world, "river", present).map((x) => x.ref.kind);
    expect(kinds).toEqual(["realm", "settlement", "settlement", "people", "language", "river"]);
    const settlements = search(made, world, "river", present)
      .filter((x) => x.ref.kind === "settlement")
      .map((x) => x.ref.id);
    expect(settlements).toEqual([big.id, small.id]);
  });

  it("breaks ties by name, then by id, so the order is stable", () => {
    const peoples = world.society.peoples.map((p) => p.id);
    expect(peoples.length).toBeGreaterThan(2);
    const made = fixture([...peoples].reverse().map((id): Entry => ["Same", "people", id]));
    const hits = search(made, world, "same", present, 50);
    const byName = peoples
      .map((id) => ({ id, text: displayName(world, { kind: "people", id }, present) }))
      .sort((a, b) => (a.text < b.text ? -1 : a.text > b.text ? 1 : a.id - b.id));
    expect(hits.map((x) => x.ref.id)).toEqual(byName.map((x) => x.id));
    expect(search(made, world, "same", present, 50)).toEqual(hits);
  });

  it("respects the limit, 12 by default", () => {
    const settlements = world.society.history.settlements;
    const many: Entry[] = settlements.slice(0, 30).map((s) => [`Velm${s.id}`, "settlement", s.id]);
    expect(many.length).toBeGreaterThan(12);
    const made = fixture(many);
    expect(search(made, world, "velm", present)).toHaveLength(12);
    expect(search(made, world, "velm", present, 5)).toHaveLength(5);
    expect(search(made, world, "velm", present, 100)).toHaveLength(many.length);
  });

  it("lists an entity that does not exist yet after the living ones of its class", () => {
    const h = world.society.history;
    const early = h.settlements.reduce((a, b) => (b.founded < a.founded ? b : a));
    const late = h.settlements.reduce((a, b) => (b.founded > a.founded ? b : a));
    expect(late.founded).toBeGreaterThan(early.founded);
    const year = late.founded - 1;
    const made = fixture([
      ["Maren", "settlement", late.id],
      ["Maren", "settlement", early.id],
    ]);
    const hits = search(made, world, "mar", year);
    expect(hits.map((x) => x.ref.id)).toEqual([early.id, late.id]);
    expect(hits[1]!.kindLabel).toBe("settlement");
    // The not-yet-born settlement is still found, under its own name.
    expect(hits[1]!.text).toBe(displayName(world, { kind: "settlement", id: late.id }, year));
  });

  it("lists what has ended after what stands and before what is not founded yet", () => {
    const h = world.society.history;
    const fallen = h.realms.find((r) => r.ended >= 0 && r.ended < present);
    const standing = h.realms.find((r) => r.ended < 0 || r.ended > present);
    expect(fallen, "a realm that fell before the present").toBeDefined();
    expect(standing, "a realm that stands at the present").toBeDefined();
    const made = fixture([
      ["Oran", "realm", fallen!.id],
      ["Oran", "realm", standing!.id],
    ]);
    const hits = search(made, world, "ora", present);
    expect(hits.map((x) => x.ref.id)).toEqual([standing!.id, fallen!.id]);
    // Before either exists, both are not founded yet and the order falls to name and id.
    const early = search(made, world, "ora", Math.min(fallen!.founded, standing!.founded) - 1);
    expect(early).toHaveLength(2);
  });

  it("does not offer a province under a name that is not coined yet", () => {
    const record = world.society.names.find(
      (r, i) =>
        r.kind === "province" && r.coinedYear > 0 && index.names.id[i]! >= 0 && r.text.length > 2,
    )!;
    const i = world.society.names.indexOf(record);
    const province = index.names.id[i]!;
    const made = fixture([[record.text, "province", province]]);
    const query = record.text.slice(0, 3);
    expect(search(made, world, query, record.coinedYear - 1)).toEqual([]);
    const found = search(made, world, query, record.coinedYear);
    expect(found).toHaveLength(1);
    expect(found[0]!.text).toBe(record.text);
    expect(found[0]!.kindLabel).toBe("province");
  });

  it("labels each hit with its kind at the viewed year", () => {
    const h = world.society.history;
    const state = stateAt(h, present);
    const realm = h.realms.find((r) => state.realmAlive[r.id] === 1)!;
    const city = h.settlements.find((s) => state.settlementAlive[s.id] === 1)!;
    const role = ["village", "town", "city"][state.settlementRole[city.id]!];
    const made = fixture([
      ["Zed", "realm", realm.id],
      ["Zed", "settlement", city.id],
      ["Zed", "people", 0],
      ["Zed", "language", 0],
      ["Zed", "landmass", 0],
      ["Zed", "water", 0],
      ["Zed", "lake", 0],
      ["Zed", "river", 0],
    ]);
    const label = (kind: EntityKind): string =>
      search(made, world, "zed", present, 20).find((x) => x.ref.kind === kind)!.kindLabel;
    expect(["chiefdom", "kingdom", "empire", "city-state"]).toContain(label("realm"));
    expect(label("settlement")).toBe(role);
    expect(label("people")).toBe("people");
    expect(label("language")).toBe("language");
    expect(["continent", "island", "islet"]).toContain(label("landmass"));
    expect(label("water")).toBe("sea");
    expect(label("lake")).toBe("lake");
    expect(label("river")).toBe("river");
  });

  it("finds every living realm by the first letters of its own name", () => {
    const h = world.society.history;
    const state = stateAt(h, present);
    let tried = 0;
    for (const r of h.realms) {
      if (state.realmAlive[r.id] !== 1) continue;
      const bare = world.society.names[r.nameId]!.text;
      const hits = search(index, world, bare.slice(0, 3), present);
      expect(
        hits.some((x) => x.ref.kind === "realm" && x.ref.id === r.id),
        bare,
      ).toBe(true);
      tried++;
    }
    expect(tried).toBeGreaterThan(0);
  });
});
