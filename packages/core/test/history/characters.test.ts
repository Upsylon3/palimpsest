import { beforeAll, describe, expect, it } from "vitest";
import {
  EPITHETS,
  chooseGivenName,
  createCharacter,
  drawTraits,
  recordDeath,
} from "../../src/history/characters";
import { beginReign, createCourt, type Court } from "../../src/history/court";
import type { SimContext } from "../../src/history/simulate";
import { TRAIT, type Arms, type Cause, type Culture } from "../../src/history/types";
import { createStreams } from "../../src/rng/streams";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { contextFor } from "./helpers";

let world: World;
beforeAll(() => {
  world = generateWorld({ seed: "characters", size: "tiny", historyYears: 100 });
});

const culture = (martial: number, mercantile = 0.5): Culture => ({
  subsistence: "farming",
  seafaring: 0.3,
  martial,
  mercantile,
});
const PAIRS = [
  [TRAIT.ambitious, TRAIT.content],
  [TRAIT.capable, TRAIT.inept],
  [TRAIT.brave, TRAIT.craven],
  [TRAIT.just, TRAIT.cruel],
] as const;
const ARMS: Arms = {
  division: 0,
  tinctures: [0, 0],
  ordinary: -1,
  ordinaryTincture: 0,
  charge: 0,
  chargeCount: 1,
  chargeTincture: 3,
  difference: "none",
  differenceTincture: 0,
};
const illness = (character: number): Cause => ({
  kind: "condition",
  code: "illness",
  province: -1,
  realm: -1,
  people: 0,
  value: 0,
  character,
});

/** A context with the world's languages, peoples and names, an empty history and one dynasty. */
function court(): { ctx: SimContext; court: Court } {
  const ctx = contextFor(world, 100);
  ctx.society.languages.push(...world.society.languages);
  ctx.society.peoples.push(...world.society.peoples);
  ctx.book.records.push(...world.society.names);
  ctx.society.history.dynasties.push({
    id: 0,
    nameId: 0,
    founder: 0,
    foundingEvent: 0,
    people: 0,
    parent: -1,
    arms: ARMS,
    extinct: -1,
  });
  ctx.log.add({
    year: 0,
    type: "people-founded",
    province: 0,
    cell: -1,
    realms: [],
    peoples: [0],
    settlements: [],
    wars: [],
    provinces: [0],
    causes: [illness(-1)],
    effects: [],
    notable: false,
  });
  return { ctx, court: createCourt() };
}

describe("drawTraits", () => {
  it("draws exactly two traits from two different pairs", () => {
    const rng = createStreams("traits")("a");
    for (let i = 0; i < 10_000; i++) {
      const t = drawTraits(rng, culture(0.5), []);
      const pairs = PAIRS.filter(([a, b]) => (t & (a | b)) !== 0);
      expect(pairs).toHaveLength(2);
      for (const [a, b] of pairs) expect((t & a) !== 0 && (t & b) !== 0).toBe(false);
    }
  });

  it("tilts bravery by martial culture", () => {
    for (const [martial, share] of [
      [1, 0.65],
      [0, 0.35],
    ] as const) {
      const rng = createStreams("traits")("b" + martial);
      let brave = 0;
      let either = 0;
      for (let i = 0; i < 20_000; i++) {
        const t = drawTraits(rng, culture(martial), []);
        if ((t & TRAIT.brave) !== 0) brave++;
        if ((t & (TRAIT.brave | TRAIT.craven)) !== 0) either++;
      }
      expect(brave / either).toBeGreaterThan(share - 0.03);
      expect(brave / either).toBeLessThan(share + 0.03);
    }
  });

  it("passes a parent's trait on more often than chance", () => {
    const { ctx, court: c } = court();
    const parent = createCharacter(ctx, c, {
      female: false,
      dynasty: 0,
      father: -1,
      mother: -1,
      people: 0,
      born: 0,
    });
    const record = ctx.society.history.characters[parent]!;
    record.traits = TRAIT.cruel | TRAIT.capable;
    const rng = createStreams("traits")("c");
    let cruel = 0;
    for (let i = 0; i < 10_000; i++) {
      if ((drawTraits(rng, culture(0.5), [record]) & TRAIT.cruel) !== 0) cruel++;
    }
    expect(cruel / 10_000).toBeGreaterThanOrEqual(0.4);
  });
});

describe("characters", () => {
  it("names a child after a same-sex ancestor about 40 % of the time", () => {
    const { ctx, court: c } = court();
    const father = createCharacter(ctx, c, {
      female: false,
      dynasty: 0,
      father: -1,
      mother: -1,
      people: 0,
      born: 0,
    });
    const fatherName = ctx.society.history.characters[father]!.nameId;
    const rng = createStreams("given")("a");
    let after = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const name = chooseGivenName(
        ctx,
        { female: false, dynasty: 0, father, mother: -1, people: 0, born: 20 },
        rng,
      );
      expect(world.society.peoples[0]!.givenNames.male).toContain(name);
      if (name === fatherName) after++;
    }
    // 0.4 by the custom, plus the uniform pick landing on the same name (0.6 / 30).
    expect(after / n).toBeGreaterThan(0.38);
    expect(after / n).toBeLessThan(0.46);
  });

  it("records a death once, ends the marriage, and ends a dynasty with its last member", () => {
    const { ctx, court: c } = court();
    const base = { dynasty: 0, father: -1, mother: -1, people: 0, born: 0 };
    const husband = createCharacter(ctx, c, { ...base, female: false });
    const wife = createCharacter(ctx, c, { ...base, female: true });
    expect(c.living).toEqual([husband, wife]);
    expect(c.livingMembers.get(0)).toBe(2);
    const h = ctx.society.history;
    h.marriages.push({ id: 0, husband, wife, year: 20, ended: -1, event: 0 });
    c.marriageOf.set(husband, 0);
    c.marriageOf.set(wife, 0);

    const place = { province: 0, cell: -1 };
    const first = recordDeath(ctx, c, husband, 30, [illness(husband)], place);
    expect(h.characters[husband]!.died).toBe(30);
    expect(h.characters[husband]!.deathEvent).toBe(first);
    expect(h.marriages[0]!.ended).toBe(30);
    expect(c.marriageOf.get(wife) ?? -1).toBe(-1);
    expect(c.living).toEqual([wife]);
    expect(h.dynasties[0]!.extinct).toBe(-1);

    const second = recordDeath(ctx, c, wife, 40, [illness(wife)], place);
    const died = ctx.log.events.filter((e) => e.type === "character-died");
    expect(died.map((e) => e.characters)).toEqual([[husband], [wife]]);
    expect(died.map((e) => e.dynasties)).toEqual([[0], [0]]);
    const extinct = ctx.log.events.filter((e) => e.type === "dynasty-extinct");
    expect(extinct).toHaveLength(1);
    expect(extinct[0]!.id).toBe(second + 1);
    expect(extinct[0]!.causes).toEqual([{ kind: "event", event: second }]);
    expect(extinct[0]!.dynasties).toEqual([0]);
    expect(h.dynasties[0]!.extinct).toBe(40);
    expect(c.living).toEqual([]);
    expect(c.livingMembers.get(0)).toBe(0);
  });

  it("gives epithets only from the record", () => {
    const { ctx, court: c } = court();
    const base = { dynasty: 0, father: -1, mother: -1, people: 0, female: false };
    const conqueror = createCharacter(ctx, c, { ...base, born: -20 });
    const tyrant = createCharacter(ctx, c, { ...base, born: -20 });
    const h = ctx.society.history;
    h.characters[conqueror]!.traits = TRAIT.content | TRAIT.capable;
    h.characters[tyrant]!.traits = TRAIT.cruel | TRAIT.capable;
    const blank = {
      province: 0,
      cell: -1,
      peoples: [],
      settlements: [],
      wars: [],
      provinces: [0],
      effects: [],
      notable: false,
    };
    const start = ctx.log.add({
      ...blank,
      year: 1,
      type: "realm-founded",
      realms: [0],
      causes: [{ kind: "event", event: 0 }],
    });
    beginReign(c, ctx, 0, conqueror, 1, start);
    const other = ctx.log.add({
      ...blank,
      year: 1,
      type: "realm-founded",
      realms: [1],
      causes: [{ kind: "event", event: 0 }],
    });
    beginReign(c, ctx, 1, tyrant, 1, other);
    for (const year of [3, 4, 5]) {
      ctx.log.add({
        ...blank,
        year,
        type: "province-conquered",
        realms: [0, 1],
        causes: [{ kind: "event", event: start }],
      });
    }
    const place = { province: 0, cell: -1 };
    recordDeath(ctx, c, conqueror, 6, [illness(conqueror)], place);
    recordDeath(ctx, c, tyrant, 6, [illness(tyrant)], place);
    expect(EPITHETS[h.characters[conqueror]!.epithet]).toBe("the Conqueror");
    expect(h.characters[tyrant]!.epithet).toBe(-1);
  });
});
