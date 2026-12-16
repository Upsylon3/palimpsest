import { describe, expect, it } from "vitest";
import { INNOVATION } from "../../src/history/innovations";
import { checkHistoryInvariants } from "../../src/history/invariants";
import { generateWorld } from "../../src/world/generate";
import type { InvariantViolation, World } from "../../src/world/types";
import type { WorldSettingsInput } from "../../src/world/settings";

function summary(world: World): string {
  return checkHistoryInvariants(world)
    .map((v) => `${v.code}: ${v.message}`)
    .join("\n");
}

const TINY_SEEDS = [
  "palimpsest-golden",
  "inv-0",
  "det-0",
  "a",
  "history-5",
  "inv-1",
  "inv-2",
  "inv-3",
] as const;

describe("checkHistoryInvariants", () => {
  it("passes every invariant on every tiny seed", () => {
    for (const seed of TINY_SEEDS) {
      expect(summary(generateWorld({ seed, size: "tiny" })), `seed ${seed}`).toBe("");
    }
  }, 240_000);

  it("passes every invariant on tiny with 100 and 3000 years of history", () => {
    for (const years of [100, 3000]) {
      for (const seed of ["palimpsest", "a", "c"]) {
        const world = generateWorld({ seed, size: "tiny", historyYears: years });
        expect(summary(world), `seed ${seed}, ${years} years`).toBe("");
        expect(world.society.history.snapshots.at(-1)!.year).toBe(years);
      }
    }
  }, 240_000);

  // The size users actually get, with a long history but not the full 1500 years.
  it("passes every invariant on standard palimpsest and a with 600 years", () => {
    for (const seed of ["palimpsest", "a"]) {
      const world = generateWorld({ seed, size: "standard", historyYears: 600 });
      expect(summary(world), `seed ${seed}`).toBe("");
    }
  }, 240_000);

  it("passes on a world with one founding people and on a turbulent one", () => {
    const settings: Partial<WorldSettingsInput>[] = [
      { foundingPeoples: 1 },
      { turbulence: 1 },
      { turbulence: 0 },
    ];
    for (const extra of settings) {
      const world = generateWorld({ seed: "inv-2", size: "tiny", ...extra });
      expect(summary(world), JSON.stringify(extra)).toBe("");
    }
  });
});

describe("checkHistoryInvariants: every code catches its corruption", () => {
  const cache = new Map<string, World>();
  /** A tiny world, generated once per seed. */
  function base(seed: string): World {
    let w = cache.get(seed);
    if (w === undefined) {
      w = generateWorld({ seed, size: "tiny" });
      cache.set(seed, w);
    }
    return w;
  }

  /**
   * A world with wars, a realm that fell and two languages, and events after the first fall
   * and the first peace (for the cases that place a realm or a war after its end): the first of
   * the tiny seeds that has them.
   */
  function rich(): World {
    for (const seed of TINY_SEEDS) {
      const w = base(seed);
      const h = w.society.history;
      const last = h.events.at(-1)?.year ?? -1;
      const fell = h.realms.filter((r) => r.ended >= 0).map((r) => r.ended);
      const peace = h.wars.filter((x) => x.ended >= 0).map((x) => x.ended);
      if (
        h.wars.length > 0 &&
        fell.length > 0 &&
        Math.min(...fell) < last &&
        peace.length > 0 &&
        Math.min(...peace) < last &&
        w.society.languages.length >= 2 &&
        h.settlements.length >= 2 &&
        h.events.some((e) => e.type === "province-conquered")
      ) {
        return w;
      }
    }
    throw new Error("no tiny seed has wars, a conquest, a fallen realm and two languages");
  }

  function codesAfter(corrupt: (w: World) => void): string[] {
    const w = structuredClone(rich());
    corrupt(w);
    return [...new Set(checkHistoryInvariants(w).map((v: InvariantViolation) => v.code))];
  }

  it("starts from a clean world", () => {
    expect(summary(rich())).toBe("");
  });

  it("event-order: an id out of place and a year going back", () => {
    expect(
      codesAfter((w) => {
        w.society.history.events[2]!.id = 99;
      }),
    ).toContain("event-order");
    expect(
      codesAfter((w) => {
        const ev = w.society.history.events;
        ev[ev.length - 1]!.year = 0;
      }),
    ).toContain("event-order");
  });

  it("cause-forward: a cause on the event itself", () => {
    expect(
      codesAfter((w) => {
        const e = w.society.history.events[5]!;
        e.causes = [{ kind: "event", event: e.id }];
      }),
    ).toContain("cause-forward");
  });

  it("cause-missing: an event with no cause", () => {
    expect(
      codesAfter((w) => {
        w.society.history.events[5]!.causes = [];
      }),
    ).toContain("cause-missing");
  });

  it("capital-outside: a capital moved to a settlement of another province", () => {
    expect(
      codesAfter((w) => {
        const h = w.society.history;
        const last = h.snapshots.at(-1)!;
        const r = [...last.realmAlive].findIndex((a) => a === 1);
        const cap = h.settlements[last.realmCapital[r]!]!;
        const other = h.settlements.find(
          (s) => s.province !== cap.province && last.settlementAlive[s.id] === 1,
        )!;
        last.provinceOwner[other.province] = -1;
        last.realmCapital[r] = other.id;
      }),
    ).toContain("capital-outside");
  });

  it("owner-dead-realm: a province owned by a realm that is not alive", () => {
    expect(
      codesAfter((w) => {
        const last = w.society.history.snapshots.at(-1)!;
        const p = [...last.provinceOwner].findIndex((o) => o >= 0);
        last.realmAlive[last.provinceOwner[p]!] = 0;
      }),
    ).toContain("owner-dead-realm");
  });

  it("owner-dead-realm: an event that involves a realm after it fell", () => {
    expect(
      codesAfter((w) => {
        const h = w.society.history;
        const fell = h.events.find((e) => e.type === "realm-fell")!;
        const later = h.events.find((e) => e.id > fell.id && e.type === "settlement-grew");
        const target = later ?? h.events.at(-1)!;
        target.realms = [...target.realms, fell.realms[0]!];
      }),
    ).toContain("owner-dead-realm");
  });

  it("actor-out-of-life: a realm in an event before it was founded", () => {
    expect(
      codesAfter((w) => {
        const h = w.society.history;
        const late = h.realms.reduce((m, r) => (r.founded > m.founded ? r : m));
        h.events[0]!.realms = [late.id];
      }),
    ).toContain("actor-out-of-life");
  });

  it("province-overfed: a province far above what it feeds", () => {
    expect(
      codesAfter((w) => {
        const last = w.society.history.snapshots.at(-1)!;
        const p = [...last.provincePeople].findIndex((x) => x >= 0);
        last.provincePopulation[p] = 1e9;
      }),
    ).toContain("province-overfed");
  });

  it("settlement-outside: a settlement placed in another province", () => {
    expect(
      codesAfter((w) => {
        const h = w.society.history;
        const a = h.settlements[0]!;
        const b = h.settlements.find((s) => s.province !== a.province)!;
        a.cell = b.cell;
      }),
    ).toContain("settlement-outside");
  });

  it("replay-mismatch: a snapshot that the effects do not reproduce", () => {
    expect(
      codesAfter((w) => {
        const s = w.society.history.snapshots[1]!;
        s.provinceOwner[0] = s.provinceOwner[0] === 0 ? 1 : 0;
      }),
    ).toContain("replay-mismatch");
  });

  it("name-unique: two names with the same text", () => {
    expect(
      codesAfter((w) => {
        const names = w.society.names;
        names[1]!.text = names[0]!.text.toUpperCase();
      }),
    ).toContain("name-unique");
  });

  it("name-language: a settlement named in a language of a people not holding the province", () => {
    expect(
      codesAfter((w) => {
        const so = w.society;
        const s = so.history.settlements[0]!;
        const name = so.names[s.nameId]!;
        name.languageId = (name.languageId + 1) % so.languages.length;
      }),
    ).toContain("name-language");
  });

  it("name-language: a province named in the wrong language", () => {
    expect(
      codesAfter((w) => {
        const so = w.society;
        const id = so.features.province.find((n) => n >= 0)!;
        const name = so.names[id]!;
        name.languageId = (name.languageId + 1) % so.languages.length;
      }),
    ).toContain("name-language");
  });

  it("war-shape: a war against itself and a war that ends before it begins", () => {
    expect(
      codesAfter((w) => {
        const war = w.society.history.wars[0]!;
        war.defender = war.attacker;
      }),
    ).toContain("war-shape");
    expect(
      codesAfter((w) => {
        const h = w.society.history;
        const war = h.wars[0]!;
        war.ended = war.started - 1;
      }),
    ).toContain("war-shape");
  });

  it("war-shape: a conquest whose realms are not [winner, loser] of its war", () => {
    expect(
      codesAfter((w) => {
        const e = w.society.history.events.find((x) => x.type === "province-conquered")!;
        e.realms = [e.realms[1]!, e.realms[0]!];
      }),
    ).toContain("war-shape");
  });

  it("cause-missing: a condition that names a province that does not exist", () => {
    expect(
      codesAfter((w) => {
        const e = w.society.history.events.find((x) =>
          x.causes.some((c) => c.kind === "condition"),
        )!;
        const c = e.causes.find((x) => x.kind === "condition")!;
        if (c.kind === "condition") c.province = 1_000_000;
      }),
    ).toContain("cause-missing");
  });

  it("actor-out-of-life: a settlement, a war and a people in an event before they began", () => {
    expect(
      codesAfter((w) => {
        const h = w.society.history;
        const late = h.settlements.reduce((m, s) => (s.founded > m.founded ? s : m));
        h.events[0]!.settlements = [late.id];
      }),
    ).toContain("actor-out-of-life");
    expect(
      codesAfter((w) => {
        const h = w.society.history;
        h.events[0]!.wars = [h.wars[h.wars.length - 1]!.id];
      }),
    ).toContain("actor-out-of-life");
    expect(
      codesAfter((w) => {
        const e = w.society.history.events[0]!;
        w.society.peoples[e.peoples[0]!]!.founded = 5;
      }),
    ).toContain("actor-out-of-life");
    // A war that has ended is out of life after its last year, too.
    expect(
      codesAfter((w) => {
        const h = w.society.history;
        const war = h.wars.find((x) => x.ended >= 0 && x.ended < h.years)!;
        h.events[h.events.length - 1]!.wars = [war.id];
      }),
    ).toContain("actor-out-of-life");
  });

  it("snapshot-years: a snapshot in the wrong year", () => {
    expect(
      codesAfter((w) => {
        w.society.history.snapshots[1]!.year += 1;
      }),
    ).toContain("snapshot-years");
    expect(
      codesAfter((w) => {
        w.society.history.snapshots.pop();
      }),
    ).toContain("snapshot-years");
  });

  /** The first event a character decided, and the reigns of the first realm with two. */
  const decided = (w: World) => w.society.history.events.find((e) => e.actor >= 0)!;
  const twoReigns = (w: World) => {
    const reigns = w.society.history.reigns;
    const realm = reigns.find((r) => reigns.filter((o) => o.realm === r.realm).length >= 2)!.realm;
    return reigns.filter((r) => r.realm === realm);
  };
  const child = (w: World) => w.society.history.characters.find((c) => c.mother >= 0)!;

  it.each<[string, (w: World) => void]>([
    [
      "actor-minor",
      (w) => {
        const e = decided(w);
        w.society.history.characters[e.actor]!.born = e.year - 5;
      },
    ],
    [
      "actor-dead",
      (w) => {
        const e = decided(w);
        w.society.history.characters[e.actor]!.died = e.year - 1;
      },
    ],
    [
      "ruler-dead",
      (w) => {
        const reign = w.society.history.reigns[0]!;
        w.society.history.characters[reign.ruler]!.died = reign.start - 1;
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
        w.society.history.characters[reign.ruler]!.born = reign.start;
      },
    ],
    [
      "reign-overlap",
      (w) => {
        twoReigns(w)[0]!.end = -1;
      },
    ],
    [
      "birth-mother-age",
      (w) => {
        const c = child(w);
        w.society.history.characters[c.mother]!.born = c.born - 10;
      },
    ],
    [
      "birth-after-mother-death",
      (w) => {
        const c = child(w);
        w.society.history.characters[c.mother]!.died = c.born - 1;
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
        w.society.history.characters[m.wife]!.born = m.year - 10;
      },
    ],
    [
      "marriage-of-dead",
      (w) => {
        const m = w.society.history.marriages[0]!;
        w.society.history.characters[m.wife]!.died = m.year - 1;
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
      "union-cycle",
      (w) => {
        const h = w.society.history;
        const last = h.events.at(-1)!;
        for (const realms of [
          [0, 1],
          [1, 0],
        ]) {
          h.events.push({ ...last, id: h.events.length, type: "realm-inherited", realms });
        }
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
          goods: ["grain"],
          opened: 90,
          closed: -1,
          volume: new Float32Array(1),
        });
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
        w.society.history.wars[0]!.goal = [0, 1, 2, 3];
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
        h.events
          .at(-1)!
          .effects.push(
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
        const c = h.characters[0]!;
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
          proselytizing: false,
          holySites: [],
        });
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
  ])("%s: its corruption is caught", (code, corrupt) => {
    expect(codesAfter(corrupt)).toContain(code);
  });
});
