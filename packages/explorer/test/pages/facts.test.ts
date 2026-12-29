import {
  findStories,
  generateWorld,
  leadOf,
  stateAt,
  type EntityKind,
  type EntityRef,
  type FlatWorld,
  type SentencePart,
} from "@palimpsest/core";
import { beforeAll, describe, expect, it } from "vitest";
import { buildWorldIndex, type WorldIndex } from "../../src/worker/index-build.js";
import {
  STATUS_LABEL,
  existsAt,
  keyFacts,
  nameLine,
  titleOf,
  type Fact,
} from "../../src/ui/pages/facts/index.js";
import { buildOverlayScene } from "../../src/map/overlay/overlay-scene.js";
import { placeOf } from "../../src/ui/pages/place-of.js";
import { splitEvents, subjectEvents } from "../../src/ui/pages/subject-events.js";

let world: FlatWorld;
let index: WorldIndex;
let present: number;

beforeAll(() => {
  world = generateWorld({ seed: "pages", size: "tiny" });
  index = buildWorldIndex(world);
  present = world.society.history.years;
});

const factsAt = (ref: EntityRef, year: number): Fact[] =>
  keyFacts(world, index, ref, stateAt(world.society.history, year));

const textOf = (parts: readonly SentencePart[]): string =>
  parts.map((p) => (typeof p === "string" ? p : p.text)).join("");

const linksOf = (parts: readonly SentencePart[]): EntityRef[] =>
  parts
    .filter((p): p is { ref: EntityRef; text: string } => typeof p !== "string" && "ref" in p)
    .map((p) => p.ref);

const refsOf = (facts: readonly Fact[]): EntityRef[] => facts.flatMap((f) => linksOf(f.value));

/** One entity of every kind the world has, the first of each. */
function oneOfEach(): EntityRef[] {
  const h = world.society.history;
  const g = world.geography;
  const refs: EntityRef[] = [
    { kind: "world", id: 0 },
    { kind: "realm", id: 0 },
    { kind: "province", id: 0 },
    { kind: "settlement", id: 0 },
    { kind: "people", id: 0 },
    { kind: "language", id: 0 },
    { kind: "event", id: h.events.length - 1 },
    { kind: "landmass", id: 0 },
    { kind: "water", id: 0 },
  ];
  if (h.wars.length > 0) refs.push({ kind: "war", id: 0 });
  if (g.hydrology.lakes.length > 0) refs.push({ kind: "lake", id: g.hydrology.lakes[0]!.id });
  if (g.hydrology.rivers.length > 0) refs.push({ kind: "river", id: g.hydrology.rivers[0]!.id });
  return refs;
}

describe("keyFacts", () => {
  it("gives facts for every kind of entity", () => {
    const kinds = new Set<EntityKind>();
    for (const ref of oneOfEach()) {
      const facts = factsAt(ref, present);
      expect(facts.length, `${ref.kind} ${ref.id}`).toBeGreaterThan(0);
      for (const f of facts) {
        expect(f.label.length).toBeGreaterThan(0);
        expect(f.value.length, `${ref.kind} ${f.label}`).toBeGreaterThan(0);
      }
      kinds.add(ref.kind);
    }
    expect(kinds.size).toBeGreaterThanOrEqual(11);
  });

  it("says only that a realm is not yet founded before its founding", () => {
    const realm = world.society.history.realms.find((r) => r.founded >= 1)!;
    const facts = factsAt({ kind: "realm", id: realm.id }, realm.founded - 1);
    expect(facts).toHaveLength(1);
    expect(facts[0]!.label).toBe(STATUS_LABEL);
    expect(textOf(facts[0]!.value)).toBe(`Not yet founded — founded in Year ${realm.founded}`);
    expect(refsOf(facts)).toEqual([]);
  });

  it("uses the founded wording for a people and a language, and says a war has not begun", () => {
    // A standard world at its full length: the first people founded by a split, and its language.
    const late = generateWorld({ seed: "palimpsest", size: "standard" });
    const lateIndex = buildWorldIndex(late);
    const people = late.society.peoples.find((p) => p.founded >= 1)!;
    const language = late.society.languages[people.languageId]!;
    expect(people.founded).toBeGreaterThanOrEqual(1);
    expect(language.born).toBeGreaterThanOrEqual(1);
    const at = (ref: EntityRef, year: number): string[] =>
      keyFacts(late, lateIndex, ref, stateAt(late.society.history, year)).map((f) =>
        textOf(f.value),
      );
    expect(at({ kind: "people", id: people.id }, people.founded - 1)).toEqual([
      `Not yet founded — founded in Year ${people.founded}`,
    ]);
    expect(at({ kind: "language", id: language.id }, language.born - 1)).toEqual([
      `Not yet founded — founded in Year ${language.born}`,
    ]);
    const war = world.society.history.wars[0]!;
    expect(war.started).toBeGreaterThanOrEqual(1);
    expect(factsAt({ kind: "war", id: 0 }, war.started - 1).map((x) => textOf(x.value))).toEqual([
      `Not yet begun — begins in Year ${war.started}`,
    ]);
  });

  it("says a settlement is abandoned from the year it was abandoned, with the facts of its last year", () => {
    // A tiny world of 400 years abandons nothing (checked on many seeds), so one settlement of a
    // world made for this test is given an abandoned year; only the page's reading of the record is under test.
    const own = generateWorld({ seed: "pages", size: "tiny" });
    const ownIndex = buildWorldIndex(own);
    const ruin = own.society.history.settlements[0]!;
    ruin.abandoned = ruin.founded + 40;
    const at = (year: number): Fact[] =>
      keyFacts(
        own,
        ownIndex,
        { kind: "settlement", id: ruin.id },
        stateAt(own.society.history, year),
      );
    const facts = at(ruin.abandoned);
    expect(facts[0]!.label).toBe(STATUS_LABEL);
    expect(textOf(facts[0]!.value)).toBe(`Abandoned in Year ${ruin.abandoned}`);
    expect(textOf(facts.find((f) => f.label === "Abandoned")!.value)).toBe(
      `Year ${ruin.abandoned}`,
    );
    expect(textOf(facts.find((f) => f.label === "Role")!.value)).toMatch(/^Ruins of a /);
    // The year before it stands, with a population and no status.
    const before = at(ruin.abandoned - 1);
    expect(before.some((f) => f.label === STATUS_LABEL)).toBe(false);
    expect(before.some((f) => f.label === "Population")).toBe(true);
    expect(before.some((f) => f.label === "Abandoned")).toBe(false);
  });

  it("says an ended realm ended, then gives its last year's facts", () => {
    // 400 years of "pages" may leave every realm standing; 1 200 years end some.
    const long = generateWorld({ seed: "pages", size: "tiny", historyYears: 1200 });
    const h = long.society.history;
    const fallen = h.realms.find((r) => r.ended >= 0)!;
    expect(fallen).toBeDefined();
    const facts = keyFacts(
      long,
      buildWorldIndex(long),
      { kind: "realm", id: fallen.id },
      stateAt(h, h.years),
    );
    expect(textOf(facts[0]!.value)).toBe(`Ended in Year ${fallen.ended}`);
    expect(facts.length).toBeGreaterThan(3);
    expect(facts.find((f) => f.label === "Form")).toBeDefined();
  });

  it("links only entities that exist at the year, at several years, and so does what comes first", () => {
    const h = world.society.history;
    const { findings } = findStories(world);
    const years = [0, 1, 37, Math.floor(present / 2), present - 1, present];
    const refs: EntityRef[] = [
      { kind: "world", id: 0 },
      ...h.realms.map((r) => ({ kind: "realm", id: r.id }) as EntityRef),
      ...world.provinces.provinces
        .slice(0, 25)
        .map((p) => ({ kind: "province", id: p.id }) as EntityRef),
      ...h.settlements.slice(0, 40).map((s) => ({ kind: "settlement", id: s.id }) as EntityRef),
      ...world.society.peoples.map((p) => ({ kind: "people", id: p.id }) as EntityRef),
      ...world.society.languages.map((l) => ({ kind: "language", id: l.id }) as EntityRef),
      ...h.wars.map((w) => ({ kind: "war", id: w.id }) as EntityRef),
      ...[...h.characters].slice(-150).map(({ id }) => ({ kind: "character", id }) as EntityRef),
      ...h.dynasties.map((d) => ({ kind: "dynasty", id: d.id }) as EntityRef),
      ...h.religions.map((r) => ({ kind: "religion", id: r.id }) as EntityRef),
      ...h.landmarks.map((l) => ({ kind: "landmark", id: l.id }) as EntityRef),
      ...h.epidemics.map((e) => ({ kind: "epidemic", id: e.id }) as EntityRef),
      ...h.innovations.map((_, id) => ({ kind: "innovation", id }) as EntityRef),
      ...h.books.map((b) => ({ kind: "book", id: b.id }) as EntityRef),
      ...h.treasures.map((t) => ({ kind: "treasure", id: t.id }) as EntityRef),
      ...h.routes.slice(0, 40).map((r) => ({ kind: "route", id: r.id }) as EntityRef),
      { kind: "landmass", id: 0 },
      { kind: "water", id: 0 },
    ];
    for (const year of years) {
      const state = stateAt(h, year);
      for (const ref of refs) {
        const first = existsAt(world, ref, year) ? leadOf(world, findings, ref, state) : null;
        const told = [...(first?.what ?? []), ...(first?.unusual.flat() ?? [])];
        expect(textOf(told), `${ref.kind} ${ref.id} at ${year}`).not.toMatch(
          /undefined|NaN|null|\?| {2}| [,.]/,
        );
        for (const linked of [...linksOf(told), ...refsOf(factsAt(ref, year))]) {
          expect(
            existsAt(world, linked, year),
            `${ref.kind} ${ref.id} at ${year} links ${linked.kind} ${linked.id}`,
          ).toBe(true);
        }
      }
    }
    // An event's page tells it as of its own year.
    for (const e of [...h.events].slice(0, 120)) {
      for (const linked of refsOf(factsAt({ kind: "event", id: e.id }, e.year))) {
        expect(existsAt(world, linked, e.year)).toBe(true);
      }
    }
  });

  it("explains an event with one fact for each cause, an earlier event as a link to it", () => {
    const e = world.society.history.events.find((x) => x.causes.length >= 2)!;
    const facts = factsAt({ kind: "event", id: e.id }, present);
    expect(facts.filter((f) => f.label === "Because")).toHaveLength(e.causes.length);
    expect(textOf(facts.find((f) => f.label === "Year")!.value)).toBe(`Year ${e.year}`);
    const withEventCause = world.society.history.events.filter((x) =>
      x.causes.some((c) => c.kind === "event"),
    );
    expect(withEventCause.length).toBeGreaterThan(0);
    for (const x of withEventCause) {
      const because = factsAt({ kind: "event", id: x.id }, present).filter(
        (f) => f.label === "Because",
      );
      const linked = because.flatMap((f) => refsOf([f])).filter((r) => r.kind === "event");
      const wanted = x.causes.flatMap((c) => (c.kind === "event" ? [c.event] : []));
      expect(linked.map((r) => r.id)).toEqual(expect.arrayContaining(wanted));
    }
  });

  it("capitalises titles and the start of a fact, and says an event is still to come", () => {
    const first = world.society.history.events.get(3)!;
    const ref: EntityRef = { kind: "event", id: first.id };
    expect(titleOf(world, ref, present)).toMatch(/^The .+ in Year \d+$/);
    const facts = factsAt({ kind: "landmass", id: 0 }, present);
    expect(textOf(facts.find((f) => f.label === "Kind")!.value)).toMatch(/^[A-Z]/);
    const cause = world.society.history.events.find((e) =>
      e.causes.some((c) => c.kind === "condition"),
    )!;
    const because = factsAt({ kind: "event", id: cause.id }, present).find(
      (f) => f.label === "Because",
    )!;
    expect(textOf(because.value)).toMatch(/^[A-Z]/);
    const future = factsAt(ref, first.year - 1);
    expect(textOf(future[0]!.value)).toBe(`This happens later, in Year ${first.year}.`);
    expect(future[0]!.label).toBe(STATUS_LABEL);
  });

  it("says nothing is known of an id that does not exist, for every kind", () => {
    const kinds: EntityKind[] = [
      "world",
      "realm",
      "province",
      "settlement",
      "people",
      "language",
      "war",
      "event",
      "landmass",
      "water",
      "lake",
      "river",
    ];
    for (const kind of kinds) {
      if (kind === "world") continue;
      const facts = factsAt({ kind, id: 987654 }, present);
      expect(facts, kind).toHaveLength(1);
      expect(textOf(facts[0]!.value)).toBe("Nothing is known of this.");
    }
  });

  it("never names a province before it is named, nor a feature", () => {
    const named = world.provinces.provinces.find((p) => {
      const id = world.society.features.province[p.id]!;
      return id >= 0 && world.society.names[id]!.coinedYear >= 2;
    })!;
    expect(named).toBeDefined();
    const coined = world.society.names[world.society.features.province[named.id]!]!.coinedYear;
    const ref: EntityRef = { kind: "province", id: named.id };
    expect(titleOf(world, ref, coined - 1)).toBe("Unnamed province");
    expect(titleOf(world, ref, coined)).not.toBe("Unnamed province");
    const early = factsAt(ref, coined - 1);
    expect(textOf(early[0]!.value)).toBe(`Unnamed — named in Year ${coined}`);
    expect(nameLine(world, ref, coined - 1)).toBeNull();
    expect(nameLine(world, ref, coined)).toMatch(/^'.+' in /);
    const landmass = world.society.features.landmass.findIndex(
      (n) => n >= 0 && world.society.names[n]!.coinedYear >= 1,
    );
    if (landmass >= 0) {
      const l: EntityRef = { kind: "landmass", id: landmass };
      const year = world.society.names[world.society.features.landmass[landmass]!]!.coinedYear;
      expect(titleOf(world, l, year - 1)).toBe("Unnamed landmass");
      expect(textOf(factsAt(l, year - 1)[0]!.value)).toBe(`Unnamed — named in Year ${year}`);
      expect(textOf(factsAt(l, year)[0]!.value)).toMatch(new RegExp(`^Year ${year}`));
    }
  });

  it("shows five sample words of a language, the same every time", () => {
    const a = factsAt({ kind: "language", id: 0 }, present).find(
      (f) => f.label === "Sample words",
    )!;
    const b = factsAt({ kind: "language", id: 0 }, 0).find((f) => f.label === "Sample words")!;
    expect(textOf(a.value).split(", ")).toHaveLength(5);
    expect(textOf(a.value)).toBe(textOf(b.value));
    expect(textOf(a.value)).toMatch(/^[^ ]+ '[a-z]+'(, [^ ]+ '[a-z]+'){4}$/);
  });

  it("lists the settlements of a province and the resources it has", () => {
    const province = world.provinces.provinces.find((p) =>
      world.society.history.settlements.some((s) => s.province === p.id && s.abandoned < 0),
    )!;
    const facts = factsAt({ kind: "province", id: province.id }, present);
    expect(textOf(facts.find((f) => f.label === "Settlements")!.value)).toMatch(/^[1-9]/);
    expect(facts.find((f) => f.label === "Resources")).toBeDefined();
  });
});

describe("subjectEvents", () => {
  const events = () => world.society.history.events;

  it("reads a row of the index for realms, settlements, provinces, peoples and wars, ascending", () => {
    const some = [
      subjectEvents(index, { kind: "realm", id: 0 }),
      subjectEvents(index, { kind: "settlement", id: 0 }),
      subjectEvents(index, { kind: "province", id: 0 }),
      subjectEvents(index, { kind: "people", id: 0 }),
    ];
    for (const ids of some) expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect(some[0]).toEqual(
      events()
        .filter((e) => e.realms.includes(0))
        .map((e) => e.id),
    );
    expect(some[3]).toEqual(
      events()
        .filter((e) => e.peoples.includes(0))
        .map((e) => e.id),
    );
    expect(subjectEvents(index, { kind: "realm", id: 99999 })).toEqual([]);
  });

  it("gives a language the founding and splitting of the peoples that speak it", () => {
    for (const l of world.society.languages) {
      const speakers = new Set(
        world.society.peoples.filter((p) => p.languageId === l.id).map((p) => p.id),
      );
      const expected = events()
        .filter(
          (e) =>
            (e.type === "people-founded" || e.type === "people-split") &&
            e.peoples.some((p) => speakers.has(p)),
        )
        .map((e) => e.id);
      expect(expected.length, `language ${l.id}`).toBeGreaterThan(0);
      expect(subjectEvents(index, { kind: "language", id: l.id })).toEqual(expected);
    }
  });

  it("gives the world its notable events, an event itself and a feature none", () => {
    expect(subjectEvents(index, { kind: "world", id: 0 })).toEqual(
      events()
        .filter((e) => e.notable)
        .map((e) => e.id),
    );
    expect(subjectEvents(index, { kind: "event", id: 7 })).toEqual([7]);
    for (const kind of ["landmass", "water", "lake", "river"] as const) {
      expect(subjectEvents(index, { kind, id: 0 })).toEqual([]);
    }
  });

  it("splits events at the viewed year", () => {
    const ids = subjectEvents(index, { kind: "world", id: 0 });
    const { past, later } = splitEvents(world, ids, 100);
    expect([...past, ...later]).toEqual(ids);
    expect(past.every((id) => events().get(id)!.year <= 100)).toBe(true);
    expect(later.every((id) => events().get(id)!.year > 100)).toBe(true);
  });
});

describe("placeOf", () => {
  it("finds a point for places and none for a war or the world", () => {
    const state = stateAt(world.society.history, present);
    const scene = buildOverlayScene(world);
    for (const ref of oneOfEach()) {
      const at = placeOf(world, scene, ref, state);
      if (["world", "war", "language"].includes(ref.kind)) expect(at).toBeNull();
      else {
        expect(at, `${ref.kind} ${ref.id}`).not.toBeNull();
        expect(at!.x).toBeGreaterThanOrEqual(0);
        expect(at!.x).toBeLessThanOrEqual(world.geography.mesh.width);
      }
    }
  });
});
