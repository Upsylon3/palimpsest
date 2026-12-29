import {
  cargoAt,
  findStories,
  relationOf,
  stateAt,
  type EntityKind,
  type EntityRef,
  type SentencePart,
  type World,
} from "@palimpsest/core";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, expect, test } from "vitest";
import { keyFacts, relationWord, relationsOf, type Fact } from "../../src/ui/pages/facts/index.js";
import { subjectEvents } from "../../src/ui/pages/subject-events.js";
import { RoutePage } from "../../src/ui/pages/RoutePage.js";
import { buildWorldIndex, type WorldIndex } from "../../src/worker/index-build.js";
import { worldOfRealms } from "../world-with.js";

// A tiny world with a long history: faiths, conversions, landmarks, routes, plagues, innovations.
let world: World;
let index: WorldIndex;
let present: number;

beforeAll(() => {
  world = worldOfRealms();
  index = buildWorldIndex(world);
  present = world.society.history.years;
}, 60_000);

const factsAt = (ref: EntityRef, year: number): Fact[] =>
  keyFacts(world, index, ref, stateAt(world.society.history, year));
const fact = (facts: readonly Fact[], label: string): SentencePart[] | undefined =>
  facts.find((f) => f.label === label)?.value;
const textOf = (parts: readonly SentencePart[] | undefined): string =>
  (parts ?? []).map((p) => (typeof p === "string" ? p : p.text)).join("");
const linksOf = (parts: readonly SentencePart[] | undefined, kind: EntityKind): number[] =>
  (parts ?? []).flatMap((p) =>
    typeof p !== "string" && "ref" in p && p.ref.kind === kind ? [p.ref.id] : [],
  );

test("religion page lists its origin, holy sites and followers", () => {
  const h = world.society.history;
  const r = h.religions.find((x) => x.origin === "folk" && x.ended < 0)!;
  const s = stateAt(h, present);
  const facts = factsAt({ kind: "religion", id: r.id }, present);
  expect(textOf(fact(facts, "Origin"))).toMatch(/^The folk faith of /);
  expect(linksOf(fact(facts, "Origin"), "people")).toEqual([r.people]);
  expect(textOf(fact(facts, "Holds sacred"))).not.toBe("");
  expect(textOf(fact(facts, "Asks for"))).toMatch(/dead/);
  expect(linksOf(fact(facts, "Holy sites"), "settlement")).toEqual(r.holySites.slice(0, 6));
  const provinces = [...s.provinceReligion].filter((x) => x === r.id).length;
  expect(textOf(fact(facts, "Provinces"))).toMatch(new RegExp(`^${provinces}, `));
  const realms = h.realms.filter((_, i) => s.realmAlive[i] === 1 && s.realmReligion[i] === r.id);
  expect(linksOf(fact(facts, "Realms"), "realm")).toEqual(realms.slice(0, 6).map((x) => x.id));
});

test("a world from before faiths asked anything says nothing of it", () => {
  const h = world.society.history;
  const religions = h.religions.map((r) => ({ ...r, asks: [] }));
  const old = { ...world, society: { ...world.society, history: { ...h, religions } } };
  const facts = keyFacts(old, index, { kind: "religion", id: 0 }, stateAt(h, present));
  expect(facts.map((f) => f.label)).not.toContain("Asks for");
});

test("a fact that an event set knows which one", () => {
  const h = world.society.history;
  const taken = h.events.find((e) => e.type === "province-conquered")!;
  const why = (year: number): number | undefined =>
    factsAt({ kind: "province", id: taken.province }, year).find((f) => f.label === "Realm")!.why;
  expect(why(taken.year)).toBe(taken.id);
  const before = why(taken.year - 1)!;
  expect(before).toBeLessThan(taken.id);
  const { effects } = h.events.get(before)!;
  const [, loser] = taken.realms;
  expect(effects).toContainEqual({ kind: "owner", province: taken.province, realm: loser });
});

test("landmark page lists its builder and why it was begun", () => {
  const h = world.society.history;
  const l = h.landmarks.find((x) => x.builderCharacter >= 0 && x.built > x.begun)!;
  expect(l, "a landmark built over years by a known ruler").toBeDefined();
  const facts = factsAt({ kind: "landmark", id: l.id }, l.begun);
  expect(linksOf(fact(facts, "Built by"), "realm")).toEqual([l.builder]);
  expect(linksOf(fact(facts, "Built by"), "character")).toEqual([l.builderCharacter]);
  expect(textOf(fact(facts, "State"))).toBe(`Being built, since Year ${l.begun}`);
  const begun = subjectEvents(index, { kind: "landmark", id: l.id })
    .map((id) => h.events.get(id)!)
    .find((e) => e.type === "landmark-begun")!;
  expect(facts.filter((f) => f.label === "Why")).toHaveLength(begun.causes.length);
  expect(textOf(fact(factsAt({ kind: "landmark", id: l.id }, l.built), "State"))).toMatch(
    /^Standing, built in Year /,
  );
});

test("epidemic page lists the realms reached in order", () => {
  const h = world.society.history;
  // The one that got furthest: in a tiny world few reach a second realm.
  const e = h.epidemics
    .filter((x) => x.ended > 0)
    .sort((a, b) => b.realms.length - a.realms.length)[0]!;
  expect(e.realms.length, "an epidemic over that reached a realm").toBeGreaterThan(0);
  const over = factsAt({ kind: "epidemic", id: e.id }, e.ended);
  expect(linksOf(fact(over, "Reached"), "realm")).toEqual(e.realms.slice(0, 6));
  expect(linksOf(fact(over, "Began"), "settlement")).toEqual([e.origin]);
  expect(textOf(fact(over, "Deaths"))).toMatch(/^[\d,]+, [\d.]+% of the known world$/);
  // While it rages its toll is not known yet.
  expect(fact(factsAt({ kind: "epidemic", id: e.id }, e.began), "Deaths")).toBeUndefined();
});

test("innovation page lists its adopters by year", () => {
  const h = world.society.history;
  const id = h.innovations.findIndex(
    (x, i) =>
      x.year >= 0 &&
      h.events.some(
        (e) =>
          e.type === "innovation-adopted" &&
          e.effects.some((f) => f.kind === "innovation" && f.innovation === i),
      ),
  );
  expect(id, "an innovation another realm adopted").toBeGreaterThanOrEqual(0);
  const facts = factsAt({ kind: "innovation", id }, present);
  expect(linksOf(fact(facts, "First known"), "realm")).toEqual([h.innovations[id]!.realm]);
  const adopted = fact(facts, "Adopted by");
  expect(linksOf(adopted, "realm").length).toBeGreaterThan(0);
  const years = [...textOf(adopted).matchAll(/Year (\d+)/g)].map((m) => Number(m[1]));
  expect(years).toEqual([...years].sort((a, b) => a - b));
  expect(textOf(fact(facts, "Known in"))).toMatch(/^\d+ realms?$/);
});

test("route page lists its ends, goods and trade by decade", () => {
  const h = world.society.history;
  const r = h.routes[0]!;
  const facts = factsAt({ kind: "route", id: r.id }, present);
  expect(linksOf(fact(facts, "Between"), "settlement")).toEqual([r.from, r.to]);
  expect(textOf(fact(facts, "Goods")).toLowerCase()).toContain(cargoAt(r, present)[0]!);
  const html = renderToStaticMarkup(
    <RoutePage
      world={world}
      index={index}
      stories={findStories(world)}
      onStory={() => {}}
      state={stateAt(h, present)}
      entity={{ kind: "route", id: r.id }}
    />,
  );
  const rows = [...html.matchAll(/<th scope="row"><a [^>]*>Year (\d+)/g)].map((m) => Number(m[1]));
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.length).toBeLessThanOrEqual(15);
  expect(rows[0]).toBe(Math.floor(r.opened / 10) * 10);
});

test("settlement page lists its landmarks, trade and faith", () => {
  const h = world.society.history;
  const routes = (id: number) =>
    h.routes.filter((r) => (r.from === id || r.to === id) && r.closed < 0);
  // The page lists six at most.
  const x = h.settlements.find((t) => {
    const n = routes(t.id).length;
    return n > 0 && n <= 6 && h.landmarks.some((l) => l.settlement === t.id);
  })!;
  expect(x, "a settlement with a landmark and a route").toBeDefined();
  const s = stateAt(h, present);
  const facts = factsAt({ kind: "settlement", id: x.id }, present);
  const landmarks = h.landmarks.filter((l) => l.settlement === x.id).map((l) => l.id);
  expect(linksOf(fact(facts, "Landmarks"), "landmark")).toEqual(landmarks.slice(0, 6));
  const trade = fact(facts, "Trades with");
  expect(linksOf(trade, "route").sort()).toEqual(
    routes(x.id)
      .map((r) => r.id)
      .sort(),
  );
  expect(textOf(trade)).toMatch(/^\S+ \([a-z0-9, ]+, by (land|river|sea)\)/);
  const faith = s.provinceReligion[x.province]!;
  if (faith >= 0) expect(linksOf(fact(facts, "Faith"), "religion")).toEqual([faith]);
});

test("province page lists its faith and conversions", () => {
  const h = world.society.history;
  const e = h.events.find((x) => x.type === "province-converted")!;
  expect(e, "a conversion").toBeDefined();
  const facts = factsAt({ kind: "province", id: e.province }, present);
  const faith = stateAt(h, present).provinceReligion[e.province]!;
  expect(linksOf(fact(facts, "Faith"), "religion")).toEqual(faith >= 0 ? [faith] : []);
  expect(textOf(fact(facts, "Conversions"))).toContain(`Year ${e.year}: `);
  // Before the conversion the province's page does not list it.
  expect(
    textOf(fact(factsAt({ kind: "province", id: e.province }, e.year - 1), "Conversions")),
  ).not.toContain(`Year ${e.year}: `);
});

test("realm relations list drivers from relationOf", () => {
  const h = world.society.history;
  const s = stateAt(h, present);
  const realm = h.realms.findIndex((_, i) => relationsOf(world, s, i).length > 0);
  expect(realm, "a realm with a neighbour at the present").toBeGreaterThanOrEqual(0);
  const rows = relationsOf(world, s, realm);
  for (const row of rows) {
    const relation = relationOf(world, h, s, realm, row.realm);
    expect(row.score).toBe(relation.score);
    expect(row.drivers.map((d) => d.code)).toEqual(relation.drivers.map((d) => d.code));
    expect(row.drivers.every((d) => d.words !== "")).toBe(true);
    expect(row.word).toBe(relationWord(relation.score));
  }
  expect(rows.map((r) => r.score)).toEqual(rows.map((r) => r.score).sort((a, b) => b - a));
  expect([relationWord(2), relationWord(0.5), relationWord(0), relationWord(-0.6)]).toEqual([
    "friendly",
    "cordial",
    "wary",
    "hostile",
  ]);
});
