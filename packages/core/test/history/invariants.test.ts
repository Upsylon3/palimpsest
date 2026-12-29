import { describe, expect, it } from "vitest";
import { INNOVATION } from "../../src/history/innovations";
import { checkHistoryInvariants } from "../../src/history/invariants";
import { generateWorld } from "../../src/world/generate";
import { PRISON } from "../../src/history/captivity";
import type { EventType, History, HistoryEvent } from "../../src/history/types";
import type { InvariantViolation, World } from "../../src/world/types";
import type { WorldSettingsInput } from "../../src/world/settings";
import { LooseEvents, editable } from "../editable";
import { worldsWith } from "../world-with";

const lastOf = (h: History): HistoryEvent | undefined => h.events.get(h.events.length - 1);

function summary(world: World): string {
  return checkHistoryInvariants(world)
    .map((v) => `${v.code}: ${v.message}`)
    .join("\n");
}

// The default histories of 30 tiny worlds and two standard ones are checked in world/sweep.test.ts.
describe("checkHistoryInvariants", () => {
  it("passes on tiny worlds with 100 and 3000 years of history", () => {
    for (const years of [100, 3000]) {
      for (const seed of ["palimpsest", "a", "c"]) {
        const world = generateWorld({ seed, size: "tiny", historyYears: years });
        expect(summary(world), `seed ${seed}, ${years} years`).toBe("");
        expect(world.society.history.snapshots.at(-1)!.year).toBe(years);
      }
    }
  }, 120_000);

  it("passes with one founding people, wild and calm, on crowded islets and near a pole", () => {
    const settings: Partial<WorldSettingsInput>[] = [
      { foundingPeoples: 1 },
      { turbulence: 1 },
      { turbulence: 0 },
      { landFraction: 0.1, foundingPeoples: 16 },
      { latitudeCenter: 75, latitudeSpan: 20, historyYears: 1500 },
    ];
    for (const extra of settings) {
      const world = generateWorld({ seed: "inv-2", size: "tiny", ...extra });
      expect(summary(world), JSON.stringify(extra)).toBe("");
    }
  });
});

describe("checkHistoryInvariants on a corrupted world", () => {
  /**
   * A world with wars, a captured ruler, a dead house, a realm that fell and two languages, and
   * events after the first fall and the first peace (for the cases that place a realm or a war
   * after its end).
   */
  const isRich = (w: World): boolean => {
    const h = w.society.history;
    const last = lastOf(h)?.year ?? -1;
    const happened = (type: EventType): boolean => h.events.some((e) => e.type === type);
    return (
      h.realms.some((r) => r.ended >= 0 && r.ended < last) &&
      h.wars.some((x) => x.ended >= 0 && x.ended < last) &&
      h.dynasties.some((d) => d.extinct >= 0) &&
      w.society.languages.length >= 2 &&
      h.settlements.length >= 2 &&
      happened("province-conquered") &&
      happened("ruler-captured") &&
      h.treasures.some((t) => t.stays.length > 1)
    );
  };
  let found: World | undefined;
  const rich = (): World =>
    (found ??= worldsWith({ size: "tiny", historyYears: 2500 }, ["isle-58", "isle-2"], (all) =>
      isRich(all.at(-1)!),
    ).at(-1)!);

  function codesAfter(corrupt: (w: World) => void): string[] {
    const w = editable(rich());
    corrupt(w);
    return [...new Set(checkHistoryInvariants(w).map((v: InvariantViolation) => v.code))];
  }

  /** The first event a character decided, and the reigns of the first realm with two. */
  const decided = (w: World) => w.society.history.events.find((e) => e.actor >= 0)!;
  const twoReigns = (w: World) => {
    const reigns = w.society.history.reigns;
    const realm = reigns.find((r) => reigns.filter((o) => o.realm === r.realm).length >= 2)!.realm;
    return reigns.filter((r) => r.realm === realm);
  };
  const child = (w: World) => w.society.history.characters.find((c) => c.mother >= 0)!;

  const corruptions: [code: string, corrupt: (w: World) => void][] = [
    [
      "treasure-way",
      (w) => {
        // Still in its first town after it went to the next.
        const t = w.society.history.treasures.find((x) => x.stays.length > 1)!;
        t.stays[0]!.until = -1;
      },
    ],
    [
      "event-order",
      (w) => {
        w.society.history.events.get(2)!.id = 99;
      },
    ],
    [
      "event-order",
      (w) => {
        lastOf(w.society.history)!.year = 0;
      },
    ],
    [
      "cause-forward",
      (w) => {
        const e = w.society.history.events.get(5)!;
        e.causes = [{ kind: "event", event: e.id }];
      },
    ],
    [
      "cause-missing",
      (w) => {
        w.society.history.events.get(5)!.causes = [];
      },
    ],
    [
      "cause-missing",
      (w) => {
        // A condition that names a province that does not exist.
        const conditions = w.society.history.events.flatMap((e) => e.causes);
        const c = conditions.find((x) => x.kind === "condition")!;
        if (c.kind === "condition") c.province = 1_000_000;
      },
    ],
    [
      "capital-outside",
      (w) => {
        const h = w.society.history;
        const last = h.snapshots.at(-1)!;
        const r = [...last.realmAlive].findIndex((a) => a === 1);
        const cap = h.settlements[last.realmCapital[r]!]!;
        const other = h.settlements.find(
          (s) => s.province !== cap.province && last.settlementAlive[s.id] === 1,
        )!;
        last.provinceOwner[other.province] = -1;
        last.realmCapital[r] = other.id;
      },
    ],
    [
      "owner-dead-realm",
      (w) => {
        const last = w.society.history.snapshots.at(-1)!;
        const p = [...last.provinceOwner].findIndex((o) => o >= 0);
        last.realmAlive[last.provinceOwner[p]!] = 0;
      },
    ],
    [
      "owner-dead-realm",
      (w) => {
        // An event that involves a realm after it fell.
        const h = w.society.history;
        const fell = h.events.find((e) => e.type === "realm-fell")!;
        const later = h.events.find((e) => e.id > fell.id && e.type === "settlement-grew");
        const target = later ?? lastOf(h)!;
        target.realms = [...target.realms, fell.realms[0]!];
      },
    ],
    [
      "actor-out-of-life",
      (w) => {
        // A realm, then a settlement, a war and a people, in an event before each began.
        const h = w.society.history;
        h.events.get(0)!.realms = [h.realms.reduce((m, r) => (r.founded > m.founded ? r : m)).id];
      },
    ],
    [
      "actor-out-of-life",
      (w) => {
        const h = w.society.history;
        const late = h.settlements.reduce((m, s) => (s.founded > m.founded ? s : m));
        h.events.get(0)!.settlements = [late.id];
      },
    ],
    [
      "actor-out-of-life",
      (w) => {
        const h = w.society.history;
        h.events.get(0)!.wars = [h.wars.at(-1)!.id];
      },
    ],
    [
      "actor-out-of-life",
      (w) => {
        const e = w.society.history.events.get(0)!;
        w.society.peoples[e.peoples[0]!]!.founded = 5;
      },
    ],
    [
      "actor-out-of-life",
      (w) => {
        // A war in an event after its last year.
        const h = w.society.history;
        lastOf(h)!.wars = [h.wars.find((x) => x.ended >= 0 && x.ended < h.years)!.id];
      },
    ],
    [
      "province-overfed",
      (w) => {
        const last = w.society.history.snapshots.at(-1)!;
        const p = [...last.provincePeople].findIndex((x) => x >= 0);
        last.provincePopulation[p] = 1e9;
      },
    ],
    [
      "settlement-outside",
      (w) => {
        const h = w.society.history;
        const a = h.settlements[0]!;
        a.cell = h.settlements.find((s) => s.province !== a.province)!.cell;
      },
    ],
    [
      "replay-mismatch",
      (w) => {
        const s = w.society.history.snapshots[1]!;
        s.provinceOwner[0] = s.provinceOwner[0] === 0 ? 1 : 0;
      },
    ],
    [
      "snapshot-years",
      (w) => {
        w.society.history.snapshots[1]!.year += 1;
      },
    ],
    [
      "snapshot-years",
      (w) => {
        w.society.history.snapshots.pop();
      },
    ],
    [
      "name-unique",
      (w) => {
        const names = w.society.names;
        names[1]!.text = names[0]!.text.toUpperCase();
      },
    ],
    [
      "name-language",
      (w) => {
        // A settlement, then a province, named in a language nobody there speaks.
        const so = w.society;
        const name = so.names[so.history.settlements[0]!.nameId]!;
        name.languageId = (name.languageId + 1) % so.languages.length;
      },
    ],
    [
      "name-language",
      (w) => {
        const so = w.society;
        const name = so.names[so.features.province.find((n) => n >= 0)!]!;
        name.languageId = (name.languageId + 1) % so.languages.length;
      },
    ],
    [
      "war-shape",
      (w) => {
        const war = w.society.history.wars[0]!;
        war.defender = war.attacker;
      },
    ],
    [
      "war-shape",
      (w) => {
        const war = w.society.history.wars[0]!;
        war.ended = war.started - 1;
      },
    ],
    [
      "war-shape",
      (w) => {
        // A conquest whose realms are not [winner, loser] of its war.
        const e = w.society.history.events.find((x) => x.type === "province-conquered")!;
        e.realms = [e.realms[1]!, e.realms[0]!];
      },
    ],
    [
      "actor-minor",
      (w) => {
        const e = decided(w);
        w.society.history.characters.get(e.actor)!.born = e.year - 5;
      },
    ],
    [
      "actor-dead",
      (w) => {
        const e = decided(w);
        w.society.history.characters.get(e.actor)!.died = e.year - 1;
      },
    ],
    [
      "ruler-dead",
      (w) => {
        const reign = w.society.history.reigns[0]!;
        w.society.history.characters.get(reign.ruler)!.died = reign.start - 1;
      },
    ],
    [
      "realm-without-ruler",
      (w) => {
        for (const effect of w.society.history.events.find((e) => e.type === "realm-founded")!
          .effects) {
          if (effect.kind === "ruler") effect.character = -1;
        }
      },
    ],
    [
      "regent-needed",
      (w) => {
        const reign = w.society.history.reigns[0]!;
        w.society.history.characters.get(reign.ruler)!.born = reign.start;
      },
    ],
    [
      "reign-overlap",
      (w) => {
        twoReigns(w)[0]!.end = -1;
      },
    ],
    [
      "reign-end",
      (w) => {
        w.society.history.reigns.find((r) => r.end >= 0)!.out = "";
      },
    ],
    [
      "reign-end",
      (w) => {
        const h = w.society.history;
        h.reigns.find((r) => r.end >= 0 && h.characters.get(r.ruler)!.died !== r.end)!.out =
          "murder";
      },
    ],
    [
      "crown-laid-down",
      (w) => {
        const [before, after] = twoReigns(w);
        before!.out = "abdication";
        after!.ruler = before!.ruler;
      },
    ],
    ...(
      [
        [
          "captivity-endless",
          (w, taken) => {
            const h = w.society.history;
            h.events = new LooseEvents(h.events.filter((e) => e.id <= taken.id));
            taken.year -= PRISON.years + 1;
          },
        ],
        [
          "captive-acts",
          (w, taken) => {
            const after = w.society.history.events.get(taken.id + 1)!;
            after.type = "peace";
            after.actor = taken.subjects[0]!.id;
          },
        ],
        [
          "captive-ungoverned",
          (w, taken) => {
            w.society.history.characters.get(taken.subjects[1]!.id)!.born = taken.year - 10;
          },
        ],
      ] satisfies [string, (w: World, taken: HistoryEvent) => void][]
    ).map(([code, corrupt]): [string, (w: World) => void] => [
      code,
      (w) =>
        corrupt(
          w,
          w.society.history.events.find((e) => e.type === "ruler-captured")!,
        ),
    ]),
    [
      "birth-mother-age",
      (w) => {
        const c = child(w);
        w.society.history.characters.get(c.mother)!.born = c.born - 10;
      },
    ],
    [
      "birth-after-mother-death",
      (w) => {
        const c = child(w);
        w.society.history.characters.get(c.mother)!.died = c.born - 1;
      },
    ],
    [
      "succession-ineligible",
      (w) => {
        const h = w.society.history;
        const e = h.events.find(
          (x) =>
            x.type === "succession" &&
            !x.causes.some((c) => c.kind === "condition" && c.code === "no-heir"),
        )!;
        h.reigns.find((r) => r.ruler === e.subjects[0]!.id && r.start === e.year)!.dynasty = 999;
      },
    ],
    [
      "dynasty-extinct-early",
      (w) => {
        const h = w.society.history;
        const d = h.dynasties.find((x) => x.extinct >= 0)!;
        h.characters.find((c) => c.dynasty === d.id)!.died = d.extinct + 5;
      },
    ],
    [
      "arms-duplicate",
      (w) => {
        const h = w.society.history;
        h.dynasties[1]!.arms = structuredClone(h.dynasties[0]!.arms);
      },
    ],
    [
      "marriage-minor",
      (w) => {
        const m = w.society.history.marriages[0]!;
        w.society.history.characters.get(m.wife)!.born = m.year - 10;
      },
    ],
    [
      "marriage-of-dead",
      (w) => {
        const m = w.society.history.marriages[0]!;
        w.society.history.characters.get(m.wife)!.died = m.year - 1;
      },
    ],
    [
      "bigamy",
      (w) => {
        const marriages = w.society.history.marriages;
        const m = marriages.find((x) => x.ended < 0 || x.ended > x.year)!;
        marriages.push({ ...m, id: marriages.length });
      },
    ],
    [
      "marriage-kin",
      (w) => {
        const h = w.society.history;
        const m = h.marriages[0]!;
        const mother = h.characters.find((c) => c.sex === "female" && c.id !== m.wife)!;
        for (const id of [m.husband, m.wife]) h.characters.get(id)!.mother = mother.id;
      },
    ],
    [
      "union-cycle",
      (w) => {
        const h = w.society.history;
        const last = lastOf(h)!;
        const inherited = [
          [0, 1],
          [1, 0],
        ].map((realms, i): HistoryEvent => {
          return { ...last, id: h.events.length + i, type: "realm-inherited", realms };
        });
        h.events = new LooseEvents([...h.events, ...inherited]);
      },
    ],
    [
      "route-endpoint-dead",
      (w) => {
        const h = w.society.history;
        const gone = h.settlements[0]!;
        gone.abandoned = 100;
        h.routes.push({
          id: h.routes.length,
          from: gone.id,
          to: gone.id + 1,
          mode: "land",
          provinces: [gone.province],
          cargo: [{ year: 90, goods: ["grain"] }],
          opened: 90,
          closed: -1,
          volume: new Float32Array(1),
        });
      },
    ],
    [
      "route-cargo",
      (w) => {
        const h = w.society.history;
        const r = h.routes[0]!;
        r.cargo.push({ year: h.years + 1, goods: ["salt"] });
      },
    ],
    [
      "source-years",
      (w) => {
        const h = w.society.history;
        h.sources.push({ id: h.sources.length, good: "gems", provinces: [], found: 9, spent: 8 });
      },
    ],
    [
      "craft-years",
      (w) => {
        const { crafts, settlements } = w.society.history;
        const since = settlements[0]!.founded - 1;
        crafts.push({ id: 0, good: "glass", settlement: 0, since, until: -1, from: -1 });
      },
    ],
    [
      "wealth-negative",
      (w) => {
        w.society.history.snapshots.at(-1)!.realmWealth[0] = -1;
      },
    ],
    [
      "goal-too-large",
      (w) => {
        // More than even a horde aims at.
        w.society.history.wars[0]!.goal = Array.from({ length: 99 }, (_, i) => i);
      },
    ],
    [
      "overlord-dead",
      (w) => {
        const h = w.society.history;
        const fell = h.realms.find((r) => r.ended >= 0)!;
        const other = h.realms.find((r) => r.id !== fell.id)!;
        const after = h.events.find((e) => e.year > fell.ended)!;
        after.effects.push({ kind: "overlord", realm: other.id, overlord: fell.id });
      },
    ],
    [
      "vassal-cycle",
      (w) => {
        const h = w.society.history;
        lastOf(h)!.effects.push(
          { kind: "overlord", realm: 0, overlord: 1 },
          { kind: "overlord", realm: 1, overlord: 0 },
        );
      },
    ],
    [
      "ally-at-war-with-ally",
      (w) => {
        // An alliance between the two sides of the first war, in force from its declaration.
        const h = w.society.history;
        const war = h.wars[0]!;
        const id = h.treaties.length;
        h.treaties.push({
          id,
          kind: "alliance",
          year: war.started,
          ended: -1,
          parties: [war.attacker, war.defender],
          war: -1,
          provinces: [],
          tribute: 0,
        });
        for (const snap of h.snapshots)
          snap.treatyActive = Uint8Array.from([...snap.treatyActive, 0]);
        const declared = h.events.find((e) => e.type === "war-declared" && e.wars[0] === war.id)!;
        declared.effects.push({ kind: "treaty-active", treaty: id, active: true });
      },
    ],
    [
      "religion-ended-held",
      (w) => {
        // The first folk faith ends in year 1 while its people's provinces still hold it.
        w.society.history.religions[0]!.ended = 1;
      },
    ],
    [
      "prophet-minor",
      (w) => {
        const h = w.society.history;
        const c = h.characters.get(0)!;
        h.religions.push({
          id: h.religions.length,
          nameId: -1,
          people: -1,
          origin: "prophet",
          parent: 0,
          founder: c.id,
          founded: c.born + 5,
          ended: -1,
          aspects: ["law"],
          asks: [],
          proselytizing: false,
          holySites: [],
        });
      },
    ],
    [
      "asks-amiss",
      (w) => {
        // A people that both burns its dead and raises mounds over them.
        const { asks } = w.society.history.religions[0]!;
        const rite = asks.some((t) => t.ask === "burned") ? "mounds" : "burned";
        asks.push({ ask: rite, from: 3, until: -1 });
      },
    ],
    [
      "population-negative",
      (w) => {
        w.society.history.snapshots.at(-1)!.provincePopulation[0] = -5;
      },
    ],
    [
      "epidemic-overlap-province",
      (w) => {
        // Two lesser epidemics sick in the same province in the same year.
        const h = w.society.history;
        const p = h.settlements[0]!.province;
        for (const id of [h.epidemics.length, h.epidemics.length + 1]) {
          h.epidemics.push({
            id,
            kind: "lesser",
            origin: 0,
            began: 50,
            ended: 52,
            deaths: 1,
            population: 1000,
            realms: [],
            provinces: [p],
            infected: [50],
          });
        }
      },
    ],
    [
      "name-history-order",
      (w) => {
        // A second name taken the year before the settlement was founded.
        const s = w.society.history.settlements[0]!;
        s.names.push({ year: s.founded - 1, nameId: s.nameId });
      },
    ],
    [
      "assimilated-early",
      (w) => {
        // A realm's founding passed off as an assimilation: its province was never held before.
        const e = w.society.history.events.find((x) => x.type === "realm-founded")!;
        e.type = "province-assimilated";
      },
    ],
    [
      "innovation-before-era",
      (w) => {
        // The first realm takes up the heavy plough (era 250) at its founding, before year 250.
        const e = w.society.history.events.find((x) => x.type === "realm-founded" && x.year < 250)!;
        e.effects.push({
          kind: "innovation",
          realm: e.realms[0]!,
          innovation: INNOVATION["heavy-plough"],
        });
      },
    ],
    [
      "innovation-missing-requirement",
      (w) => {
        // The first realm takes up the three-field rotation at its founding, with no plough.
        const e = w.society.history.events.find((x) => x.type === "realm-founded")!;
        e.effects.push({
          kind: "innovation",
          realm: e.realms[0]!,
          innovation: INNOVATION["three-field"],
        });
      },
    ],
    [
      "landmark-transition",
      (w) => {
        // The first landmark goes straight from nothing to standing.
        for (const e of w.society.history.events) {
          const f = e.effects.find((x) => x.kind === "landmark");
          if (f?.kind === "landmark") {
            f.state = 2;
            return;
          }
        }
      },
    ],
    [
      "landmark-before-builder",
      (w) => {
        // The first landmark is credited to a character who never reigned.
        const h = w.society.history;
        h.landmarks[0]!.builderCharacter = h.characters.find(
          (c) => !h.reigns.some((r) => r.ruler === c.id),
        )!.id;
      },
    ],
    [
      "book-copies",
      (w) => {
        // The only copy of a book is gone, and yet the book is not lost.
        const { books, settlements } = w.society.history;
        const year = settlements[0]!.founded;
        const copies = [{ settlement: 0, from: year, until: year }];
        const book = { author: 0, year, settlement: 0, about: null, form: 0, copies, lost: -1 };
        books.push({ id: books.length, kind: "songs", words: ["wolf", "river"], ...book });
      },
    ],
  ];

  it("names what is wrong", () => {
    expect(summary(rich())).toBe("");
    const missed = corruptions.flatMap(([code, corrupt], i) =>
      codesAfter(corrupt).includes(code) ? [] : [`${code} (case ${i})`],
    );
    expect(missed).toEqual([]);
  });
});
