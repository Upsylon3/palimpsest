import {
  FORM_NOUNS,
  displayName,
  foldName,
  generateWorld,
  governmentAt,
  nameIsShared,
  placeQualifier,
  regnalNumber,
  reignsOf,
  stateAt,
  type EntityKind,
  type World,
} from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import {
  KIND_WORDS,
  SEARCH_LIMIT,
  roleWhenFounded,
  search,
  searchAnnouncement,
} from "../src/ui/search-index.js";
import { INDEX_KINDS, buildWorldIndex, type WorldIndex } from "../src/worker/index-build.js";

let world: World;
let index: WorldIndex;
let present: number;
let worlds: World[];

beforeAll(() => {
  world = generateWorld({ seed: "index", size: "tiny" });
  index = buildWorldIndex(world);
  present = world.society.history.years;
  worlds = [
    world,
    generateWorld({ seed: "a", size: "tiny" }),
    generateWorld({ seed: "c", size: "tiny" }),
    generateWorld({ seed: "palimpsest", size: "standard" }),
  ];
}, 60_000);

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
      // Each made-up record is coined when the entity's real record was.
      coined: Int32Array.from(
        entries.map(([, kind, id]) => {
          const k = INDEX_KINDS.indexOf(kind);
          for (let j = 0; j < index.names.id.length; j++) {
            if (index.names.kind[j] === k && index.names.id[j] === id)
              return index.names.coined[j]!;
          }
          return 0;
        }),
      ),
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
    // A realm and a people that stand at the present: what has ended ranks after what exists.
    const realm = h.realms.find((r) => state.realmAlive[r.id] === 1)!.id;
    const people = world.society.peoples.find((p) => state.peopleAlive[p.id] === 1)!.id;
    const made = fixture([
      ["Rivera", "river", 0],
      ["Rivera", "people", people],
      ["Rivera", "settlement", small.id],
      ["Rivera", "language", 0],
      ["Rivera", "settlement", big.id],
      ["Rivera", "realm", realm],
    ]);
    // "rive", not "river": a kind word would list the world's rivers after these.
    const kinds = search(made, world, "rive", present).map((x) => x.ref.kind);
    expect(kinds).toEqual(["realm", "settlement", "settlement", "people", "language", "river"]);
    const settlements = search(made, world, "rive", present)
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
    expect(hits[1]!.kindLabel).toMatch(
      new RegExp(`^(village|town|city), from Year ${late.founded}$`),
    );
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
    const before = Math.min(fallen!.founded, standing!.founded) - 1;
    const early = search(made, world, "ora", before);
    const byText = [fallen!.id, standing!.id].sort((a, b) => {
      const ta = displayName(world, { kind: "realm", id: a }, before);
      const tb = displayName(world, { kind: "realm", id: b }, before);
      return ta < tb ? -1 : ta > tb ? 1 : a - b;
    });
    expect(early.map((x) => x.ref.id)).toEqual(byText);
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
    const city = h.settlements.find((s) => state.settlementAlive[s.id] === 1)!;
    const role = ["village", "town", "city"][state.settlementRole[city.id]!];
    const made = fixture([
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
    expect(label("settlement")).toBe(role);
    expect(label("people")).toBe("people");
    expect(label("language")).toBe("language");
    expect(label("landmass")).toBe(
      world.geography.landmasses[0]!.kind === "continent" ? "continent" : "island",
    );
    expect(label("water")).toBe("sea");
    expect(label("lake")).toBe("lake");
    expect(label("river")).toBe("river");
  });

  it("labels a realm by its government at the viewed year, for every form that occurs", () => {
    const found = new Set<string>();
    for (const w of worlds) {
      const idx = buildWorldIndex(w);
      const h = w.society.history;
      for (const year of [Math.floor(h.years / 2), h.years]) {
        for (const r of h.realms) {
          if (r.founded > year || (r.ended >= 0 && r.ended <= year)) continue;
          const bare = w.society.names[r.nameId]!.text;
          const hit = search(idx, w, bare, year, 50).find(
            (x) => x.ref.kind === "realm" && x.ref.id === r.id,
          );
          expect(hit, `${bare} at ${year}`).toBeDefined();
          const expected = FORM_NOUNS[governmentAt(h, r.id, year)]!;
          expect(hit!.kindLabel).toBe(expected);
          found.add(expected);
        }
      }
    }
    expect([...found].sort()).toEqual(["chiefdom", "city-state", "empire", "kingdom"]);
  });

  it("says when an entity that has ended or is not founded yet lives, in its kind", () => {
    const h = world.society.history;
    const fallen = h.realms.find((r) => r.ended >= 0 && r.ended < present)!;
    const early = h.realms.find((r) => r.founded > 0)!;
    const made = fixture([
      ["Oran", "realm", fallen.id],
      ["Oran", "realm", early.id],
    ]);
    const kindAt = (year: number, id: number): string =>
      search(made, world, "ora", year, 5).find((x) => x.ref.id === id)!.kindLabel;
    expect(kindAt(present, fallen.id)).toMatch(new RegExp(`^[\\w-]+, until Year ${fallen.ended}$`));
    expect(kindAt(early.founded - 1, early.id)).toMatch(
      new RegExp(`^[\\w-]+, from Year ${early.founded}$`),
    );
    expect(kindAt(early.founded, early.id)).toMatch(/^[\w-]+$/);
    // A settlement, in a world that has an abandoned one: "ruin, until Year N" after, and
    // "village, from Year N" (its role then) before.
    const w = worlds.find((x) => x.society.history.settlements.some((y) => y.abandoned >= 0))!;
    const idx = buildWorldIndex(w);
    const abandoned = w.society.history.settlements.find((x) => x.abandoned >= 0)!;
    const born = w.society.history.settlements.find((x) => x.founded > 0)!;
    const base = idx.names;
    const rows = [abandoned.id, born.id].map((id) =>
      base.id.findIndex((v, j) => v === id && base.kind[j] === 2),
    );
    const sm: WorldIndex = {
      ...idx,
      names: {
        text: rows.map(() => "Mar"),
        folded: rows.map(() => "mar"),
        kind: Uint8Array.from(rows.map((j) => base.kind[j]!)),
        id: Int32Array.from(rows.map((j) => base.id[j]!)),
        coined: Int32Array.from(rows.map((j) => base.coined[j]!)),
      },
    };
    const at = (year: number, id: number): string =>
      search(sm, w, "mar", year, 5).find((x) => x.ref.id === id)!.kindLabel;
    expect(at(w.society.history.years, abandoned.id)).toBe(
      `ruin, until Year ${abandoned.abandoned}`,
    );
    expect(at(born.founded - 1, born.id)).toMatch(
      new RegExp(`^(village|town|city), from Year ${born.founded}$`),
    );
  });

  it("does not offer a landmass, sea, lake or river before its name is coined", () => {
    const features = (["landmass", "water", "lake", "river"] as const).flatMap((kind) =>
      INDEX_KINDS.indexOf(kind) < 0
        ? []
        : Array.from(index.names.id, (id, j) => ({
            j,
            id,
            kind: INDEX_KINDS[index.names.kind[j]!]!,
          })).filter((x) => x.kind === kind && x.id >= 0 && index.names.coined[x.j]! > 0),
    );
    expect(features.length, "a feature coined after year 0").toBeGreaterThan(0);
    const f = features[0]!;
    const coined = index.names.coined[f.j]!;
    const full = index.names.folded[f.j]!;
    const has = (year: number): boolean =>
      search(index, world, full, year, 50).some((x) => x.ref.kind === f.kind && x.ref.id === f.id);
    expect(coined).toBeGreaterThan(0);
    expect(has(coined - 1)).toBe(false);
    expect(has(coined)).toBe(true);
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

/** The land each realm owns in the year of a state, km². */
function realmAreas(w: World, year: number): Float64Array {
  const state = stateAt(w.society.history, year);
  const area = new Float64Array(w.society.history.realms.length);
  for (const p of w.provinces.provinces) {
    const owner = state.provinceOwner[p.id]!;
    if (owner >= 0) area[owner]! += p.areaKm2;
  }
  return area;
}

describe("search by kind word", () => {
  it("lists the realms of a form that stand in the viewed year, largest first, whatever the case", () => {
    // A world with at least two kingdoms at the present.
    const w = worlds.find((x) => {
      const h = x.society.history;
      const s = stateAt(h, h.years);
      return (
        h.realms.filter((r) => s.realmAlive[r.id] === 1 && s.realmGovernment[r.id] === 1).length >=
        2
      );
    });
    expect(w, "a world with two kingdoms").toBeDefined();
    const idx = buildWorldIndex(w!);
    const h = w!.society.history;
    const year = h.years;
    const state = stateAt(h, year);
    const area = realmAreas(w!, year);
    const kingdoms = h.realms
      .filter(
        (r) =>
          state.realmAlive[r.id] === 1 && FORM_NOUNS[governmentAt(h, r.id, year)] === "kingdom",
      )
      .map((r) => r.id)
      .sort((a, b) => area[b]! - area[a]! || a - b);
    const hits = search(idx, w!, "kingdom", year, 50);
    expect(hits.map((x) => x.ref)).toEqual(kingdoms.map((id) => ({ kind: "realm", id })));
    expect(hits.every((x) => x.kindLabel === "kingdom")).toBe(true);
    expect(search(idx, w!, "Kingdoms", year, 50)).toEqual(hits);
    expect(search(idx, w!, "  KINGDOM ", year, 50)).toEqual(hits);
    // The limit still holds.
    expect(search(idx, w!, "kingdom", year, 1)).toEqual(hits.slice(0, 1));
  });

  it("lists every kind its word names, and only what stands or is named in the viewed year", () => {
    const standard = worlds[3]!;
    const idx = buildWorldIndex(standard);
    const h = standard.society.history;
    for (const year of [Math.floor(h.years / 3), h.years]) {
      const state = stateAt(h, year);
      for (const [word, kinds] of Object.entries(KIND_WORDS)) {
        const hits = search(idx, standard, word, year, 500);
        for (const hit of hits) {
          // A name that starts with the word comes first, whatever its kind.
          if (foldName(hit.text).startsWith(foldName(word))) continue;
          expect(kinds, `${word} at ${year}: ${hit.text} is a ${hit.kindLabel}`).toContain(
            hit.kindLabel.replace(/, (from|until) Year \d+$/, ""),
          );
          if (hit.ref.kind === "realm") expect(state.realmAlive[hit.ref.id]).toBe(1);
          if (hit.ref.kind === "settlement") expect(state.settlementAlive[hit.ref.id]).toBe(1);
          if (hit.ref.kind === "people") expect(state.peopleAlive[hit.ref.id]).toBe(1);
          if (hit.ref.kind === "war") expect(h.wars[hit.ref.id]!.started).toBeLessThanOrEqual(year);
          if (hit.ref.kind === "province") {
            const name = standard.society.names[standard.society.features.province[hit.ref.id]!]!;
            expect(name.coinedYear).toBeLessThanOrEqual(year);
          }
        }
      }
      // Every word finds something in a standard world at the present (wars, seas, rivers...).
      if (year === h.years) {
        for (const word of [
          "realm",
          "city",
          "village",
          "river",
          "lake",
          "sea",
          "people",
          "language",
          "war",
          "province",
          "continent",
        ]) {
          expect(search(idx, standard, word, year).length, word).toBeGreaterThan(0);
        }
      }
    }
  });

  it("orders settlements by population, rivers by length and wars by how much happened in them", () => {
    const standard = worlds[3]!;
    const idx = buildWorldIndex(standard);
    const h = standard.society.history;
    const year = h.years;
    const state = stateAt(h, year);
    const pops = search(idx, standard, "towns", year, 100).map(
      (x) => state.settlementPopulation[x.ref.id]!,
    );
    expect(pops.length).toBeGreaterThan(1);
    expect(pops).toEqual([...pops].sort((a, b) => b - a));

    const mesh = standard.geography.mesh;
    const lengthOf = (id: number): number => {
      const cells = standard.geography.hydrology.rivers.find((r) => r.id === id)!.cells;
      let km = 0;
      for (let i = 1; i < cells.length; i++) {
        km += Math.hypot(
          mesh.x[cells[i]!]! - mesh.x[cells[i - 1]!]!,
          mesh.y[cells[i]!]! - mesh.y[cells[i - 1]!]!,
        );
      }
      return km;
    };
    const lengths = search(idx, standard, "rivers", year, 100).map((x) => lengthOf(x.ref.id));
    expect(lengths.length).toBeGreaterThan(1);
    expect(lengths).toEqual([...lengths].sort((a, b) => b - a));

    // Wars: those going on first, then the ended ones, each by their number of events (after
    // any name that starts with the word).
    const wars = search(idx, standard, "war", year, 500).filter((x) => x.ref.kind === "war");
    expect(wars.length).toBeGreaterThan(1);
    const key = wars.map((x) => {
      const war = h.wars[x.ref.id]!;
      const events = idx.byWar.start[x.ref.id + 1]! - idx.byWar.start[x.ref.id]!;
      return { ongoing: war.ended < 0 || war.ended > year ? 0 : 1, events };
    });
    const sorted = [...key].sort((a, b) => a.ongoing - b.ongoing || b.events - a.events);
    expect(key).toEqual(sorted);
    expect(wars[0]!.text).toMatch(/^The war between /);
  });

  it("filters a kind by the rest of the query, the kind word first or last", () => {
    const standard = worlds[3]!;
    const idx = buildWorldIndex(standard);
    const year = standard.society.history.years;
    const rivers = search(idx, standard, "river", year, 500);
    const named = rivers.find((x) => x.text.length > 4)!;
    const part = foldName(named.text).slice(1, 4);
    for (const query of [`river ${part}`, `${part} river`, `Rivers ${part.toUpperCase()}`]) {
      const hits = search(idx, standard, query, year, 500);
      expect(
        hits.some((x) => x.ref.kind === "river" && x.ref.id === named.ref.id),
        query,
      ).toBe(true);
      expect(hits.every((x) => x.ref.kind === "river" && foldName(x.text).includes(part))).toBe(
        true,
      );
    }
    // A kind and a text that nothing matches find nothing, and a text that is not a kind word
    // with another word is not a kind query.
    expect(search(idx, standard, "river zzzq", year)).toEqual([]);
    // Wars are filtered by the realms in their title.
    const war = search(idx, standard, "war", year, 500).find((x) => x.ref.kind === "war")!;
    const realm =
      standard.society.names[
        standard.society.history.realms[standard.society.history.wars[war.ref.id]!.attacker]!.nameId
      ]!.text;
    const byRealm = search(idx, standard, `war ${realm}`, year, 500);
    expect(byRealm.some((x) => x.ref.kind === "war" && x.ref.id === war.ref.id)).toBe(true);
    expect(byRealm.every((x) => x.ref.kind === "war")).toBe(true);
  });

  it("ranks the names that match the word itself before the kind's list", () => {
    const made = fixture([["Riverholm", "settlement", 0]]);
    const hits = search(made, world, "river", present, 50);
    expect(hits[0]!.ref).toEqual({ kind: "settlement", id: 0 });
    expect(hits.length).toBeGreaterThan(1);
    expect(hits.slice(1).every((x) => x.ref.kind === "river")).toBe(true);
  });

  it("finds a realm by its title as the map writes it", () => {
    const h = world.society.history;
    const state = stateAt(h, present);
    let tried = 0;
    for (const r of h.realms) {
      if (state.realmAlive[r.id] !== 1) continue;
      const title = displayName(world, { kind: "realm", id: r.id }, present);
      const hits = search(index, world, title, present, 50);
      expect(
        hits.some((x) => x.ref.kind === "realm" && x.ref.id === r.id),
        title,
      ).toBe(true);
      // "City of X" also looks among the cities, and a city-state's seat often has its name.
      const kinds = title.startsWith("City of ") ? ["realm", "settlement"] : ["realm"];
      expect(
        hits.every((x) => kinds.includes(x.ref.kind)),
        title,
      ).toBe(true);
      tried++;
    }
    expect(tried).toBeGreaterThan(0);
  });

  it("knows a settlement's role in its founding year without replaying the log", () => {
    for (const w of worlds.slice(0, 3)) {
      const idx = buildWorldIndex(w);
      const h = w.society.history;
      for (const s of h.settlements) {
        expect(roleWhenFounded(w, idx, s.id), `settlement ${s.id}`).toBe(
          stateAt(h, s.founded).settlementRole[s.id],
        );
      }
    }
  });

  it("has no word that is a key of every object", () => {
    expect(search(index, world, "constructor", present)).toEqual([]);
    expect(search(index, world, "toString", present)).toEqual([]);
  });
});

describe("searchAnnouncement", () => {
  it("counts the names found, and says that only the first are shown when the list was cut", () => {
    expect(searchAnnouncement(0)).toBe("No name matches.");
    expect(searchAnnouncement(1)).toBe("1 name found.");
    expect(searchAnnouncement(7)).toBe("7 names found.");
    // Exactly as many as the list holds is a whole list, not a cut one.
    expect(searchAnnouncement(SEARCH_LIMIT)).toBe(`${SEARCH_LIMIT} names found.`);
    expect(searchAnnouncement(SEARCH_LIMIT + 1)).toBe(`First ${SEARCH_LIMIT} names shown.`);
    expect(SEARCH_LIMIT).toBe(12);
    expect(searchAnnouncement(13)).toBe("First 12 names shown.");
  });

  it("is said for a real search that finds more names than the list holds", () => {
    const standard = worlds[3]!;
    const made = buildWorldIndex(standard);
    const years = standard.society.history.years;
    const found = search(made, standard, "a", years, SEARCH_LIMIT + 1);
    expect(found).toHaveLength(SEARCH_LIMIT + 1);
    expect(searchAnnouncement(found.length)).toBe("First 12 names shown.");
    const few = search(made, standard, "zzzq", years, SEARCH_LIMIT + 1);
    expect(searchAnnouncement(few.length)).toBe("No name matches.");
  });
});

describe("search for the new kinds and the names places share", () => {
  let standard: World;
  let made: WorldIndex;
  let years: number;
  beforeAll(() => {
    standard = worlds[3]!;
    made = buildWorldIndex(standard);
    years = standard.society.history.years;
  });

  it("search qualifies a repeated place name", () => {
    const h = standard.society.history;
    const names = standard.society.names;
    // A living settlement whose name another place also bears.
    const shared = h.settlements.find(
      (x) =>
        x.abandoned < 0 &&
        x.names.length === 1 &&
        nameIsShared(names, x.nameId) &&
        placeQualifier(standard, { kind: "settlement", id: x.id }, years) !== null,
    )!;
    expect(shared).toBeDefined();
    const text = names[shared.nameId]!.text;
    const hit = search(made, standard, text, years, 50).find(
      (x) => x.ref.kind === "settlement" && x.ref.id === shared.id,
    )!;
    expect(hit.text).toMatch(new RegExp(`^${text}, (in|on) \\S`));
  });

  it("search finds a former name and says so", () => {
    const h = standard.society.history;
    const renamed = h.settlements.find((x) => x.names.length > 1 && x.abandoned < 0)!;
    expect(renamed).toBeDefined();
    const former = standard.society.names[renamed.names[0]!.nameId]!.text;
    const now = standard.society.names[renamed.names.at(-1)!.nameId]!.text;
    const hit = search(made, standard, former, years, 50).find(
      (x) => x.ref.kind === "settlement" && x.ref.id === renamed.id,
    )!;
    expect(hit.text.startsWith(now)).toBe(true);
    expect(hit.kindLabel).toMatch(new RegExp(`formerly ${former}$`));
  });

  it('search "Aldric II" finds that ruler first', () => {
    const h = standard.society.history;
    // A second ruler of a name whose "II" no other realm's ruler shares.
    const seconds = h.reigns.filter(
      (r) => regnalNumber(standard.society, r) === 2 && reignsOf(h, r.ruler)[0] === r,
    );
    const nameOf = (r: (typeof seconds)[number]) =>
      foldName(standard.society.names[h.characters[r.ruler]!.nameId]!.text);
    const second = seconds.find(
      (r) => seconds.filter((o) => nameOf(o) === nameOf(r)).length === 1,
    )!;
    expect(second).toBeDefined();
    const given = standard.society.names[h.characters[second.ruler]!.nameId]!.text;
    const hits = search(made, standard, `${given} II`, years);
    expect(hits[0]!.ref).toEqual({ kind: "character", id: second.ruler });
    expect(hits[0]!.text.startsWith(`${given} II`)).toBe(true);
    // "king" lists the kings reigning at the present.
    const kings = search(made, standard, "king", years, 50).filter(
      (x) => x.ref.kind === "character",
    );
    for (const k of kings) expect(k.kindLabel).toBe("king");
  });
});
