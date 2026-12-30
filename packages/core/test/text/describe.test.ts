import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { describeCause, describeEvent, describePlain } from "../../src/text/describe";
import type { SentencePart } from "../../src/text/entity";
import { displayName, glossLine, isYearPart, rulerName } from "../../src/text/entity";
import type { EntityKind, EntityRef } from "../../src/text/entity";
import { governmentBefore } from "../../src/text/entity";
import { GOOD, GOODS } from "../../src/history/goods";
import { INNOVATIONS } from "../../src/history/innovations";
import { stateAt } from "../../src/history/state";
import type {
  Cause,
  Character,
  Book,
  ConditionCode,
  Dynasty,
  Route,
  Effect,
  EventType,
  HistoryEvent,
  Landmark,
  Realm,
  Reign,
  Settlement,
  Subject,
  Treasure,
  TreasureWay,
  War,
} from "../../src/history/types";
import { ObjectList } from "../../src/list/list";
import { generateWorld } from "../../src/world/generate";
import type { World } from "../../src/world/types";
import { LooseEvents } from "../editable";

const BANNED = /gore|slaughter|butcher|rape|torture|mutilat|bloodbath/i;
const SEEDS = ["palimpsest-golden", "history-5", "det-0"] as const;

/** Enough event ids for every wording of a kind to come up. */
const IDS = 200;
const ids = Array.from({ length: IDS }, (_, id) => id);

let worlds: World[];
beforeAll(() => {
  worlds = SEEDS.map((seed) => generateWorld({ seed, size: "tiny", historyYears: 400 }));
});

const textOf = (parts: readonly SentencePart[]): string =>
  parts.map((p) => (typeof p === "string" ? p : p.text)).join("");
const linksOf = (parts: readonly SentencePart[]): { ref: EntityRef; text: string }[] =>
  parts.filter((p): p is { ref: EntityRef; text: string } => typeof p !== "string" && "ref" in p);

const EVENT_TYPES: Record<EventType, true> = {
  "people-founded": true,
  "province-settled": true,
  "settlement-founded": true,
  "settlement-grew": true,
  "settlement-declined": true,
  "settlement-abandoned": true,
  famine: true,
  drought: true,
  "great-winter": true,
  "people-split": true,
  "realm-founded": true,
  "province-joined": true,
  "government-changed": true,
  "capital-moved": true,
  "war-declared": true,
  battle: true,
  peace: true,
  "province-conquered": true,
  revolt: true,
  "realm-fell": true,
  succession: true,
  regency: true,
  usurpation: true,
  "dynasty-founded": true,
  "cadet-branch-founded": true,
  "dynasty-extinct": true,
  "law-changed": true,
  "royal-marriage": true,
  "realm-inherited": true,
  "realm-partitioned": true,
  "province-transferred": true,
  "route-opened": true,
  "route-closed": true,
  "route-turned": true,
  "source-found": true,
  "source-spent": true,
  "craft-begun": true,
  "craft-ended": true,
  "secret-out": true,
  "road-rose": true,
  "road-moved": true,
  "road-fell": true,
  "alliance-formed": true,
  "alliance-ended": true,
  "vassal-sworn": true,
  "vassal-freed": true,
  "treaty-signed": true,
  "treaty-ended": true,
  "religion-founded": true,
  "religion-schism": true,
  "council-held": true,
  "realm-converted": true,
  "province-converted": true,
  "epidemic-began": true,
  "epidemic-reached": true,
  "epidemic-ended": true,
  "culture-shifted": true,
  "province-assimilated": true,
  "settlement-renamed": true,
  "innovation-appeared": true,
  "innovation-adopted": true,
  "landmark-begun": true,
  "landmark-built": true,
  "landmark-damaged": true,
  "landmark-rebuilt": true,
  "landmark-ruined": true,
  siege: true,
  "settlement-sacked": true,
  fire: true,
  flood: true,
  earthquake: true,
  eruption: true,
  "quarter-founded": true,
  "market-granted": true,
  "walls-raised": true,
  raid: true,
  "lands-met": true,
  "colony-founded": true,
  "colony-freed": true,
  "soldiers-hired": true,
  feud: true,
  "league-formed": true,
  "league-joined": true,
  "league-parted": true,
  "head-chosen": true,
  "temple-founded": true,
  "book-written": true,
  "library-burned": true,
  accident: true,
  murder: true,
  abdication: true,
  "ruler-captured": true,
  "ruler-freed": true,
  "treasure-made": true,
  "treasure-taken": true,
  "treasure-given": true,
  "treasure-sold": true,
  "treasure-stolen": true,
  "treasure-lost": true,
  "treasure-found": true,
};
const CONDITION_CODES: Record<ConditionCode, true> = {
  "fertile-land": true,
  "population-pressure": true,
  "sea-crossing": true,
  growth: true,
  decline: true,
  "bad-harvest": true,
  "distance-from-kin": true,
  "separated-by-sea": true,
  kinship: true,
  "claim-on-kin": true,
  "border-dispute": true,
  "strength-advantage": true,
  grievance: true,
  "foreign-rule": true,
  overextension: true,
  "lost-capital": true,
  "ruler-died": true,
  "no-heir": true,
  "minor-ruler": true,
  "ruler-trait": true,
  unrest: true,
  defeat: true,
  law: true,
  ambition: true,
  "last-of-line": true,
  "royal-marriage": true,
  dowry: true,
  inheritance: true,
  "partible-law": true,
  surplus: true,
  need: true,
  "trade-ties": true,
  "war-closed-route": true,
  "market-moved": true,
  "by-way-of": true,
  "rare-land": true,
  "worked-out": true,
  "craft-land": true,
  "good-gone": true,
  hunting: true,
  riding: true,
  ford: true,
  "thin-ice": true,
  "steep-paths": true,
  feasting: true,
  "palace-stairs": true,
  "court-enemies": true,
  "old-age": true,
  mourning: true,
  "storm-at-sea": true,
  ransom: true,
  "ransom-land": true,
  escape: true,
  "long-captivity": true,
  crowds: true,
  "great-road": true,
  stargazers: true,
  "craftsmen-came": true,
  "craftsmen-called": true,
  "craftsmen-taken": true,
  "craftsmen-fled": true,
  undersold: true,
  "woods-burned": true,
  "secret-married": true,
  "trade-fell": true,
  alliance: true,
  protection: true,
  tribute: true,
  debt: true,
  "succession-claim": true,
  "plague-years": true,
  "famine-years": true,
  conquest: true,
  mission: true,
  "ruler-faith": true,
  zeal: true,
  "distance-from-holy-site": true,
  "rule-wanted": true,
  "rule-refused": true,
  "faith-asks": true,
  "good-wanted": true,
  "dry-wells": true,
  portage: true,
  "faith-majority": true,
  "trade-route": true,
  crowding: true,
  "long-rule": true,
  coast: true,
  "wars-fought": true,
  contact: true,
  "suitable-land": true,
  "holy-site": true,
  "border-threat": true,
  prestige: true,
  "river-crossing": true,
  "port-traffic": true,
  "great-reign": true,
  "remote-piety": true,
  sacked: true,
  neglect: true,
  "timber-houses": true,
  "dry-season": true,
  "crowded-streets": true,
  "high-water": true,
  storm: true,
  "restless-ground": true,
  "other-way-of-life": true,
  "clan-leader": true,
  "clans-part": true,
  plunder: true,
  "raid-by-sea": true,
  "rule-over-sea": true,
  quarrel: true,
  "dry-land": true,
  "cold-land": true,
  "sinking-plate": true,
  "war-weary": true,
  "common-trade": true,
  "term-over": true,
  "long-peace": true,
  hegemony: true,
  "other-faith": true,
  "lives-by-plunder": true,
  "raids-over": true,
  piracy: true,
  "raiders-nest": true,
  "rich-city": true,
  school: true,
  "learned-from-book": true,
  masters: true,
  "rich-source": true,
  thieves: true,
};

/** The refs a sentence about `e` may link: its place, participants and causes. */
function allowed(e: HistoryEvent): Set<string> {
  const out = new Set<string>();
  const add = (kind: string, id: number): void => {
    if (id >= 0) out.add(`${kind}:${id}`);
  };
  add("province", e.province);
  for (const p of e.provinces) add("province", p);
  for (const r of e.realms) add("realm", r);
  for (const p of e.peoples) add("people", p);
  for (const s of e.settlements) add("settlement", s);
  for (const w of e.wars) add("war", w);
  for (const x of e.subjects) if (["book", "road", "treasure"].includes(x.kind)) add(x.kind, x.id);
  for (const c of e.causes) {
    if (c.kind === "event") add("event", c.event);
    else {
      add("province", c.province);
      add("realm", c.realm);
      add("people", c.people);
      if (c.code === "high-water" || c.code === "ford") add("river", c.value);
      if (c.code === "sinking-plate") add("volcano", c.value);
    }
  }
  return out;
}

/** What `describePlain` must name: the realms, peoples, settlements, wars and the place. */
function participants(e: HistoryEvent): EntityRef[] {
  const out: EntityRef[] = [];
  if (e.province >= 0) out.push({ kind: "province", id: e.province });
  for (const r of e.realms) out.push({ kind: "realm", id: r });
  for (const p of e.peoples) if (p >= 0) out.push({ kind: "people", id: p });
  for (const s of e.settlements) out.push({ kind: "settlement", id: s });
  for (const w of e.wars) out.push({ kind: "war", id: w });
  return out;
}

/** A tiny world whose history is replaced by one hand-made event of every type (and a few more). */
function fixture(base: World): {
  world: World;
  byType: Record<EventType, HistoryEvent>;
  /** A peace whose other realm was already gone: one realm only. */
  lonePeace: HistoryEvent;
} {
  const f = base.society.features.province;
  const named = [...f].map((n, i) => (n >= 0 ? i : -1)).filter((i) => i >= 0);
  expect(named.length).toBeGreaterThanOrEqual(2);
  const [p0, p1] = named as [number, number];
  const p2 = named[2] ?? p0;
  const seat = (p: number): number => base.provinces.provinces[p]!.seat;
  const name = (k: number): number => Math.min(k, base.society.names.length - 1);

  const realms: Realm[] = [
    {
      id: 0,
      nameId: name(3),
      founded: 120,
      ended: 300,
      people: 0,
      foundingEvent: 8,
      law: "elective",
    },
    {
      id: 1,
      nameId: name(4),
      founded: 160,
      ended: -1,
      people: 1,
      foundingEvent: 12,
      law: "elective",
    },
  ];
  const settlements: Settlement[] = [0, 1].map((id) => ({
    id,
    nameId: name(5 + id),
    province: p1,
    cell: seat(p1),
    founded: 21,
    abandoned: -1,
    people: 0,
    // Settlement 1 is renamed in 412 (a calque, below).
    names:
      id === 1
        ? [
            { year: 21, nameId: name(6) },
            { year: 412, nameId: name(9) },
          ]
        : [{ year: 21, nameId: name(5) }],
  }));
  const wars: War[] = [
    {
      id: 0,
      attacker: 0,
      defender: 1,
      started: 200,
      ended: 205,
      goal: [p2],
      outcome: "attacker",
      goalKind: "conquest",
      attackerAllies: [],
      defenderAllies: [],
      claimant: -1,
      good: -1,
    },
  ];

  const events: HistoryEvent[] = [];
  const add = (
    year: number,
    type: EventType,
    fields: Partial<HistoryEvent> & { effects?: Effect[]; causes?: Cause[] },
  ): HistoryEvent => {
    const id = events.length;
    const e: HistoryEvent = {
      id,
      year,
      type,
      province: -1,
      cell: -1,
      realms: [],
      peoples: [],
      settlements: [],
      wars: [],
      provinces: [],
      causes:
        id === 0
          ? [
              {
                kind: "condition",
                code: "fertile-land",
                province: p0,
                realm: -1,
                people: 0,
                value: 3,
              },
            ]
          : [{ kind: "event", event: id - 1 }],
      effects: [],
      notable: false,
      subjects: [],
      actor: -1,
      ...fields,
    };
    events.push(e);
    return e;
  };
  const cond = (code: ConditionCode, f: Partial<Extract<Cause, { kind: "condition" }>>): Cause => ({
    kind: "condition",
    code,
    province: -1,
    realm: -1,
    people: -1,
    value: 1,
    ...f,
  });

  add(0, "people-founded", { province: p0, peoples: [0], provinces: [p0] });
  add(20, "province-settled", {
    province: p1,
    peoples: [0],
    provinces: [p1, p0],
    causes: [
      cond("population-pressure", { province: p0, people: 0, value: 0.7 }),
      cond("sea-crossing", { province: p0, people: 0, value: 180 }),
    ],
  });
  add(21, "settlement-founded", { province: p1, peoples: [0], settlements: [0], provinces: [p1] });
  add(60, "settlement-grew", {
    province: p1,
    peoples: [0],
    settlements: [0],
    provinces: [p1],
    causes: [cond("growth", { province: p1, people: 0, value: 4000 })],
    effects: [{ kind: "settlement-role", settlement: 0, role: 1 }],
  });
  add(90, "settlement-declined", {
    province: p1,
    peoples: [0],
    settlements: [0],
    provinces: [p1],
    causes: [cond("decline", { province: p1, people: 0, value: 900 })],
    effects: [{ kind: "settlement-role", settlement: 0, role: 0 }],
  });
  add(95, "settlement-abandoned", {
    province: p1,
    peoples: [0],
    settlements: [1],
    provinces: [p1],
  });
  add(100, "famine", {
    province: p0,
    peoples: [0, 1],
    provinces: [p0, p1, p2],
    causes: [cond("bad-harvest", { province: p0, people: 0, value: 12000 })],
  });
  add(110, "people-split", {
    province: p1,
    peoples: [0, 1],
    provinces: [p1],
    causes: [
      cond("distance-from-kin", { province: p1, people: 0, value: 700 }),
      { kind: "event", event: 1 },
    ],
    effects: [{ kind: "people-alive", people: 0, alive: false }],
  });
  add(120, "realm-founded", {
    province: p1,
    realms: [0],
    peoples: [0],
    settlements: [0],
    provinces: [p0, p1],
    causes: [
      cond("growth", { province: p1, realm: 0, people: 0, value: 2 }),
      { kind: "event", event: 2 },
    ],
    effects: [{ kind: "government", realm: 0, form: 0 }],
  });
  add(130, "province-joined", {
    province: p2,
    realms: [0],
    peoples: [1],
    provinces: [p2],
    causes: [cond("kinship", { province: p2, realm: 0, people: 1, value: 3 })],
  });
  add(140, "government-changed", {
    province: p1,
    realms: [0],
    peoples: [0],
    settlements: [0],
    causes: [cond("growth", { province: p1, realm: 0, people: 0, value: 4 })],
    effects: [{ kind: "government", realm: 0, form: 1 }],
  });
  add(150, "capital-moved", {
    province: p1,
    realms: [0],
    peoples: [0],
    settlements: [1],
    provinces: [p1],
    causes: [
      cond("lost-capital", { province: p1, realm: 0, people: 0, value: 0 }),
      { kind: "event", event: 10 },
    ],
    effects: [{ kind: "capital", realm: 0, settlement: 1 }],
  });
  add(160, "realm-founded", {
    province: p2,
    realms: [1],
    peoples: [1],
    settlements: [1],
    provinces: [p2],
    causes: [cond("growth", { province: p2, realm: 1, people: 1, value: 2 })],
    effects: [{ kind: "government", realm: 1, form: 1 }],
  });
  add(200, "war-declared", {
    province: p2,
    realms: [0, 1],
    peoples: [0, 1],
    wars: [0],
    provinces: [p2, p0],
    causes: [
      cond("claim-on-kin", { province: p2, realm: 1, people: 0, value: 2 }),
      cond("grievance", { realm: 1, people: 0, value: 12 }),
      cond("strength-advantage", { realm: 1, people: 0, value: 1.8 }),
      cond("border-dispute", { province: p0, realm: 1, people: 0, value: 55 }),
      { kind: "event", event: 12 },
    ],
    effects: [{ kind: "war-active", war: 0, active: true }],
  });
  add(201, "battle", {
    province: p2,
    realms: [0, 1],
    peoples: [0, 1],
    wars: [0],
    provinces: [p2],
    causes: [{ kind: "event", event: 13 }],
  });
  add(205, "peace", {
    province: p2,
    realms: [0, 1],
    peoples: [0, 1],
    wars: [0],
    causes: [{ kind: "event", event: 14 }],
    effects: [{ kind: "war-active", war: 0, active: false }],
  });
  add(205, "province-conquered", {
    province: p2,
    realms: [0, 1],
    peoples: [1],
    wars: [0],
    provinces: [p2],
    causes: [
      { kind: "event", event: 15 },
      { kind: "event", event: 14 },
    ],
    effects: [{ kind: "owner", province: p2, realm: 0 }],
  });
  add(250, "revolt", {
    province: p2,
    realms: [0],
    peoples: [1],
    provinces: [p2],
    causes: [
      cond("foreign-rule", { province: p2, realm: 0, people: 1, value: 0.8 }),
      cond("overextension", { province: p2, realm: 0, people: 1, value: 5 }),
      cond("grievance", { province: p2, realm: 0, people: 1, value: 0.9 }),
    ],
  });
  add(260, "government-changed", {
    province: p1,
    realms: [0],
    peoples: [0],
    settlements: [1],
    causes: [cond("growth", { province: p1, realm: 0, people: 0, value: 9 })],
    effects: [{ kind: "government", realm: 0, form: 2 }],
  });
  add(270, "government-changed", {
    province: p2,
    realms: [1],
    peoples: [1],
    causes: [cond("decline", { province: p2, realm: 1, people: 1, value: 1 })],
    effects: [{ kind: "government", realm: 1, form: 3 }],
  });
  add(300, "realm-fell", {
    province: p1,
    realms: [0],
    peoples: [0],
    settlements: [1],
    causes: [cond("decline", { realm: 0, people: 0, value: 0 })],
    effects: [{ kind: "realm-alive", realm: 0, alive: false }],
  });

  const lonePeace = add(300, "peace", {
    province: p2,
    realms: [1],
    peoples: [1],
    wars: [0],
    causes: [{ kind: "event", event: events.length - 1 }],
    effects: [{ kind: "war-active", war: 0, active: false }],
  });

  // A ruler of realm 1 dies; his son, aged 10, follows with his mother as regent until he is 16.
  const person = (id: number, sex: "male" | "female", born: number, father = -1, mother = -1) => ({
    id,
    nameId: name(id),
    sex,
    born,
    died: id === 0 ? 300 : -1,
    father,
    mother,
    dynasty: -1,
    people: 1,
    birthProvince: p2,
    traits: [],
    roles: [],
  });
  const characters: Character[] = [
    person(0, "male", 260),
    person(1, "male", 290, 0, 2),
    person(2, "female", 270),
  ];
  const succession = add(300, "succession", {
    province: p2,
    realms: [1],
    causes: [
      cond("ruler-died", { province: p2, realm: 1, people: 1, value: 0 }),
      cond("minor-ruler", { province: p2, realm: 1, people: 1, value: 10 }),
    ],
    effects: [
      { kind: "ruler", realm: 1, character: 1 },
      { kind: "regent", realm: 1, character: 2 },
    ],
    subjects: [1, 0, 2].map((id) => ({ kind: "character" as const, id })),
  });
  add(306, "regency", {
    province: p2,
    realms: [1],
    causes: [{ kind: "event", event: succession.id }],
    effects: [{ kind: "regent", realm: 1, character: -1 }],
    subjects: [1, 2].map((id) => ({ kind: "character" as const, id })),
  });

  // The house of ruler 1, named after its seat; his uncle 3 seizes the throne, founds a cadet
  // branch (a coined name), and dies its last member.
  characters.push({ ...person(3, "male", 275, -1, -1), nameId: name(9) });
  const arms = {
    partition: "plain" as const,
    field: ["azure", "azure"] as ["azure", "azure"],
    ordinary: null,
    ordinaryTincture: "or" as const,
    charge: "stag" as const,
    chargeTincture: "argent" as const,
    chargeCount: 1 as const,
    difference: null,
  };
  const dynasties: Dynasty[] = [
    { id: 0, nameId: -1, seat: 0, founder: 1, founded: 306, parent: -1, extinct: -1, arms },
    {
      id: 1,
      nameId: name(8),
      seat: 0,
      founder: 3,
      founded: 310,
      parent: 0,
      extinct: 330,
      arms: { ...arms, difference: "label" },
    },
  ];
  const house = (id: number) => ({ kind: "dynasty" as const, id });
  const who = (id: number) => ({ kind: "character" as const, id });
  add(306, "dynasty-founded", {
    province: p2,
    realms: [1],
    causes: [{ kind: "event", event: succession.id }],
    subjects: [who(1), house(0)],
  });
  const usurpation = add(310, "usurpation", {
    province: p2,
    realms: [1],
    causes: [cond("ambition", { province: p2, realm: 1, people: 1, value: 3 })],
    effects: [{ kind: "ruler", realm: 1, character: 3 }],
    subjects: [who(3), who(1)],
    actor: 3,
  });
  add(310, "cadet-branch-founded", {
    province: p2,
    realms: [1],
    causes: [{ kind: "event", event: usurpation.id }],
    subjects: [who(3), house(1), house(0)],
  });
  add(320, "law-changed", {
    province: p2,
    realms: [1],
    effects: [{ kind: "law", realm: 1, law: "elective" }],
  });
  add(312, "royal-marriage", {
    province: p2,
    realms: [1, 0],
    causes: [cond("royal-marriage", { province: p2, realm: 1, people: 1, value: 1 })],
    subjects: [who(3), who(2), house(1), house(0)],
  });
  add(312, "province-transferred", {
    province: p1,
    realms: [1, 0],
    provinces: [p1],
    causes: [cond("dowry", { province: p1, realm: 0, people: 0, value: 2 })],
    effects: [{ kind: "owner", province: p1, realm: 1 }],
    subjects: [who(2), who(3)],
  });
  add(314, "realm-inherited", {
    province: p2,
    realms: [1, 0],
    causes: [cond("inheritance", { province: p2, realm: 1, people: 1, value: 3 })],
    subjects: [who(3), who(0)],
  });
  add(316, "realm-partitioned", {
    province: p1,
    realms: [0, 1],
    peoples: [0],
    settlements: [0],
    causes: [cond("partible-law", { province: p2, realm: 1, people: 1, value: 2 })],
    subjects: [who(1)],
  });
  add(330, "dynasty-extinct", {
    province: p2,
    causes: [cond("last-of-line", { province: p2, people: 1, value: 3 })],
    subjects: [house(1), who(3)],
  });

  const routes: Route[] = [
    {
      id: 0,
      from: 0,
      to: 1,
      mode: "river",
      provinces: [p1, p2],
      cargo: [
        { year: 340, goods: ["grain", "salt"] },
        { year: 345, goods: ["wine", "grain"] },
      ],
      opened: 340,
      closed: 350,
      volume: new Float32Array(1),
    },
  ];
  const route = { kind: "route" as const, id: 0 };
  const opened = add(340, "route-opened", {
    province: p1,
    realms: [0, 1],
    settlements: [0, 1],
    provinces: [p1, p2],
    causes: [
      cond("surplus", { province: p1, realm: 0, people: 0, value: 0 }),
      cond("need", { province: p2, realm: 1, people: 1, value: 0 }),
    ],
    effects: [{ kind: "route-active", route: 0, active: true }],
    subjects: [route],
  });
  add(345, "route-turned", {
    province: p1,
    realms: [0, 1],
    settlements: [0, 1],
    provinces: [p1, p2],
    causes: [
      cond("surplus", { province: p1, realm: 0, people: 0, value: 9 }),
      cond("need", { province: p2, realm: 1, people: 1, value: 9 }),
    ],
    effects: [{ kind: "route-active", route: 0, active: true }],
    subjects: [route],
  });
  const sources = [{ id: 0, good: "pearls" as const, provinces: [p1], found: 346, spent: 349 }];
  add(346, "source-found", {
    province: p1,
    realms: [0],
    peoples: [0],
    provinces: [p1],
    causes: [cond("rare-land", { province: p1, realm: 0, people: 0, value: 17 })],
    effects: [{ kind: "source", source: 0 }],
  });
  add(349, "source-spent", {
    province: p1,
    realms: [0],
    peoples: [0],
    provinces: [p1],
    causes: [cond("worked-out", { province: p1, realm: 0, people: 0, value: 3 })],
    effects: [{ kind: "source", source: 0 }],
  });
  add(350, "route-closed", {
    province: p1,
    realms: [0],
    settlements: [0, 1],
    provinces: [p1, p2],
    causes: [
      { kind: "event", event: opened.id },
      cond("war-closed-route", { province: p2, realm: 1, people: 1, value: 0 }),
      cond("trade-fell", { province: p1, realm: 0, people: 0, value: 40 }),
      cond("trade-ties", { province: p1, realm: 1, people: 1, value: 1 }),
      cond("market-moved", { province: p1, realm: 0, people: 0, value: 1 }),
      cond("by-way-of", { province: p1, realm: 0, people: 0, value: 1 }),
    ],
    effects: [{ kind: "route-active", route: 0, active: false }],
    subjects: [route],
  });

  const treaty = { kind: "treaty" as const, id: 0 };
  add(360, "alliance-formed", {
    province: p1,
    realms: [0, 1],
    causes: [
      cond("alliance", { realm: 1, people: 1, value: 31 }),
      cond("alliance", { realm: 1, people: 1, value: -24 }),
    ],
    subjects: [treaty],
  });
  add(370, "alliance-ended", {
    province: p1,
    realms: [0, 1],
    causes: [cond("alliance", { realm: 1, people: 1, value: 3 })],
    subjects: [treaty],
  });
  add(372, "vassal-sworn", {
    province: p2,
    realms: [1, 0],
    causes: [
      cond("protection", { realm: 0, people: 0, value: 6 }),
      cond("alliance", { realm: 0, people: 0, value: 22 }),
    ],
    effects: [{ kind: "overlord", realm: 1, overlord: 0 }],
    subjects: [treaty],
  });
  add(380, "vassal-freed", {
    province: p2,
    realms: [1, 0],
    effects: [{ kind: "overlord", realm: 1, overlord: -1 }],
    subjects: [treaty],
  });
  add(382, "treaty-signed", {
    province: p2,
    realms: [1, 0],
    causes: [cond("tribute", { realm: 1, people: 1, value: 20 })],
    subjects: [treaty],
  });
  add(390, "treaty-ended", {
    province: p2,
    realms: [1, 0],
    causes: [cond("tribute", { realm: 1, people: 1, value: 20 })],
    subjects: [treaty],
  });

  // Religions: the base world's first folk faith (0), and character 0 as a prophet.
  const faith = { kind: "religion" as const, id: 0 };
  add(392, "religion-founded", {
    province: p1,
    peoples: [0],
    settlements: [0],
    causes: [
      cond("famine-years", { province: p1, people: 0, value: 4 }),
      cond("plague-years", { province: p1, people: 0, value: 0 }),
      cond("conquest", { province: p1, realm: 0, people: 0, value: 2 }),
    ],
    effects: [{ kind: "province-religion", province: p1, religion: 0 }],
    subjects: [faith, { kind: "character", id: 0 }],
  });
  add(394, "religion-schism", {
    province: p2,
    realms: [1],
    causes: [cond("distance-from-holy-site", { province: p2, realm: 1, people: 1, value: 1450 })],
    subjects: [faith, faith],
  });
  add(394, "religion-schism", {
    province: p2,
    realms: [1],
    causes: [
      cond("rule-refused", { province: p2, realm: 1, people: 1, value: 0 }),
      cond("distance-from-holy-site", { province: p2, realm: 1, people: 1, value: 1450 }),
    ],
    subjects: [faith, faith],
  });
  add(395, "council-held", {
    province: p1,
    realms: [0],
    settlements: [0],
    causes: [cond("rule-wanted", { province: p1, realm: 0, people: 0, value: 3 })],
    subjects: [faith],
  });
  add(396, "realm-converted", {
    province: p1,
    realms: [0],
    causes: [
      cond("faith-majority", { province: p1, realm: 0, people: 0, value: 62 }),
      cond("ruler-faith", { province: p1, realm: 0, people: 0, value: 0 }),
    ],
    effects: [{ kind: "realm-religion", realm: 0, religion: 0 }],
    subjects: [faith],
  });
  add(398, "province-converted", {
    province: p2,
    peoples: [1],
    causes: [cond("mission", { province: p2, realm: 1, people: 1, value: 40 })],
    effects: [{ kind: "province-religion", province: p2, religion: 0 }],
    subjects: [faith],
  });

  // An epidemic of the fixture's own (0), from settlement 0 across both realms.
  const plague = { kind: "epidemic" as const, id: 0 };
  const epidemics = [
    {
      id: 0,
      kind: "great" as const,
      origin: 0,
      began: 400,
      ended: 404,
      deaths: 123_456,
      population: 2_000_000,
      realms: [0, 1],
      provinces: [p1, p2],
      infected: [400, 401],
    },
  ];
  add(400, "epidemic-began", {
    province: p1,
    settlements: [0],
    causes: [
      cond("crowding", { province: p1, realm: 0, people: 0, value: 23_456 }),
      cond("trade-route", { province: p1, realm: 0, people: 0, value: 12 }),
    ],
    effects: [{ kind: "epidemic-active", epidemic: 0, active: true }],
    subjects: [plague],
  });
  add(401, "epidemic-reached", {
    province: p2,
    realms: [1],
    causes: [cond("trade-route", { province: p2, realm: 1, people: 1, value: 7 })],
    subjects: [plague],
  });
  add(404, "epidemic-ended", {
    settlements: [0],
    effects: [{ kind: "epidemic-active", epidemic: 0, active: false }],
    subjects: [plague],
  });
  add(410, "culture-shifted", {
    province: p1,
    peoples: [0],
    causes: [cond("coast", { province: p1, people: 0, value: 80 })],
    effects: [{ kind: "culture", people: 0, trait: "seafaring", value: 0.75 }],
  });
  add(411, "province-assimilated", {
    province: p2,
    realms: [0],
    peoples: [1, 0],
    causes: [cond("long-rule", { province: p2, realm: 0, people: 1, value: 60 })],
    effects: [{ kind: "people", province: p2, people: 0 }],
  });
  add(412, "settlement-renamed", {
    province: p1,
    settlements: [1],
    peoples: [1],
    causes: [cond("long-rule", { province: p1, people: 1, value: 120 })],
    effects: [{ kind: "settlement-name", settlement: 1, name: name(9) }],
  });
  add(420, "innovation-appeared", {
    province: p1,
    realms: [0],
    causes: [cond("suitable-land", { province: p1, realm: 0, value: 0 })],
    effects: [{ kind: "innovation", realm: 0, innovation: 0 }],
  });
  add(421, "innovation-adopted", {
    province: p2,
    realms: [1],
    causes: [cond("contact", { province: p2, realm: 0, value: 0 })],
    effects: [{ kind: "innovation", realm: 1, innovation: 0 }],
  });
  // A temple at settlement 0: begun, finished, sacked, mended, then left to ruin.
  const landmarks: Landmark[] = [
    {
      id: 0,
      kind: "temple",
      nameId: name(10),
      province: p1,
      cell: -1,
      settlement: 0,
      builder: 0,
      builderCharacter: 0,
      religion: 0,
      begun: 422,
      built: 423,
      ruined: 426,
      course: [],
    },
  ];
  const temple = {
    subjects: [{ kind: "landmark" as const, id: 0 }],
    province: p1,
    settlements: [0],
  };
  add(422, "landmark-begun", {
    ...temple,
    realms: [0],
    causes: [cond("holy-site", { province: p1, realm: 0, value: 0 })],
    effects: [{ kind: "landmark", landmark: 0, state: 1 }],
  });
  add(423, "landmark-built", {
    ...temple,
    realms: [0],
    effects: [{ kind: "landmark", landmark: 0, state: 2 }],
  });
  add(424, "landmark-damaged", {
    ...temple,
    realms: [1],
    causes: [cond("sacked", { province: p1, realm: 1, value: 0 })],
    effects: [{ kind: "landmark", landmark: 0, state: 3 }],
  });
  add(425, "landmark-rebuilt", {
    ...temple,
    realms: [0],
    effects: [{ kind: "landmark", landmark: 0, state: 2 }],
  });
  add(426, "landmark-ruined", {
    ...temple,
    causes: [cond("neglect", { province: p1, realm: -1, value: 100 })],
    effects: [{ kind: "landmark", landmark: 0, state: 4 }],
  });
  const town = { province: p1, provinces: [p1], settlements: [0] };
  const loss = (settlement: number, share: number): Effect => ({
    kind: "damage",
    settlement,
    share,
    before: 4000,
    after: Math.round(4000 * (1 - share / 2)),
  });
  const siege = add(430, "siege", {
    ...town,
    realms: [0, 1],
    wars: [0],
    causes: [{ kind: "event", event: 14 }],
    effects: [{ kind: "siege", settlement: 0, held: false, months: 5 }],
  });
  add(430, "settlement-sacked", {
    ...town,
    realms: [0, 1],
    wars: [0],
    causes: [{ kind: "event", event: siege.id }],
    effects: [loss(0, 0.4)],
  });
  add(431, "fire", {
    ...town,
    causes: [cond("timber-houses", { province: p1 })],
    effects: [loss(0, 0.3)],
  });
  add(432, "flood", {
    ...town,
    settlements: [0, 1],
    causes: [cond("high-water", { province: p1, value: 0 })],
    effects: [loss(0, 0.3), loss(1, 0.1)],
  });
  add(433, "earthquake", {
    ...town,
    realms: [0],
    causes: [cond("restless-ground", { province: p1 })],
    effects: [loss(0, 0.5)],
  });

  add(434, "quarter-founded", {
    ...town,
    settlements: [0, 1],
    causes: [{ kind: "event", event: siege.id }],
    effects: [{ kind: "quarter", settlement: 0, quarter: "newcomers", of: 1 }],
  });
  const crafts = [
    { id: 0, good: "glass" as const, settlement: 0, since: 433, until: 434, from: -1 },
    { id: 1, good: "silk" as const, settlement: 0, since: 434, until: -1, from: 0 },
  ];
  add(433, "craft-begun", {
    ...town,
    realms: [0],
    causes: [cond("craft-land", { province: p1, realm: 0, value: GOODS.indexOf("glass") })],
    effects: [{ kind: "craft", craft: 0 }],
  });
  add(434, "craft-begun", {
    ...town,
    realms: [0],
    causes: [cond("craftsmen-called", { province: p1, realm: 0, value: 0 })],
    effects: [{ kind: "craft", craft: 1 }],
    actor: 0,
    subjects: [{ kind: "character", id: 0 }],
  });
  for (const type of ["road-rose", "road-moved", "road-fell"] as const) {
    add(434, type, {
      ...town,
      settlements: [0, 1],
      causes: [cond("good-gone", { province: p1, realm: 0, value: GOODS.indexOf("silk") })],
      effects: [{ kind: "road", road: 0 }],
      subjects: [{ kind: "road", id: 0 }],
    });
  }
  add(434, "craft-ended", {
    ...town,
    realms: [0],
    causes: [cond("woods-burned", { province: p1, realm: 0, value: 120 })],
    effects: [{ kind: "craft", craft: 0 }],
  });
  add(434, "secret-out", {
    province: p1,
    realms: [0],
    causes: [{ kind: "event", event: siege.id }],
    effects: [{ kind: "secret", innovation: INNOVATIONS.findIndex((v) => v.secret) }],
  });
  add(435, "market-granted", {
    ...town,
    realms: [1],
    subjects: [{ kind: "character", id: 1 }],
    causes: [cond("growth", { province: p1 })],
    effects: [{ kind: "market", settlement: 0 }],
  });
  add(436, "walls-raised", {
    ...town,
    causes: [{ kind: "event", event: siege.id }],
    effects: [{ kind: "walls", settlement: 0, wall: "stone", ring: 1, replaces: false }],
  });
  add(437, "raid", {
    ...town,
    realms: [1, 0],
    peoples: [1],
    settlements: [0, 1],
    causes: [
      cond("plunder", { province: p1, people: 1 }),
      cond("raid-by-sea", { province: p2, people: 1, value: 180 }),
    ],
    effects: [loss(0, 0.5), loss(1, 0.1), { kind: "loot", realm: 1, good: -1, lost: 240 }],
  });
  const colony = add(440, "colony-founded", {
    ...town,
    realms: [0],
    peoples: [0],
    settlements: [0, 1],
    provinces: [p1, p0],
    causes: [{ kind: "event", event: siege.id }],
  });
  add(520, "colony-freed", {
    ...town,
    realms: [0],
    peoples: [0],
    settlements: [0, 1],
    causes: [
      { kind: "event", event: colony.id },
      cond("rule-over-sea", { province: p1, realm: 0, value: 640 }),
    ],
  });
  add(521, "soldiers-hired", {
    province: p1,
    realms: [0, 1],
    peoples: [1],
    wars: [0],
    causes: [
      { kind: "event", event: colony.id },
      cond("strength-advantage", { realm: 0, people: 1, value: 1.6 }),
    ],
    effects: [{ kind: "hired", realm: 1, men: 2400 }],
  });
  add(522, "feud", {
    ...town,
    realms: [1],
    peoples: [1],
    settlements: [1, 0],
    causes: [cond("quarrel", { province: p1, people: 1, value: 1 })],
    effects: [loss(0, 0.5), { kind: "feud", years: 12, lost: 240 }],
  });
  add(523, "drought", {
    province: p0,
    peoples: [0, 1],
    provinces: [p0, p1],
    causes: [cond("dry-land", { province: p0, people: 0, value: 320 })],
    effects: [{ kind: "hunger", years: 4, lost: 21000 }],
  });
  add(524, "great-winter", {
    province: p1,
    peoples: [1],
    provinces: [p1],
    causes: [cond("cold-land", { province: p1, people: 1, value: -2 })],
    effects: [{ kind: "hunger", years: 1, lost: 900 }],
  });
  add(525, "eruption", {
    ...town,
    realms: [1],
    causes: [cond("sinking-plate", { province: p1, value: 0 })],
    effects: [loss(0, 0.5), { kind: "eruption", ash: 340 }],
    subjects: [{ kind: "volcano", id: 0 }],
  });

  add(526, "league-formed", {
    ...town,
    realms: [1, 0],
    peoples: [1],
    settlements: [1, 0],
    provinces: [p0, p1],
    causes: [
      cond("war-weary", { realm: 0, value: 6 }),
      cond("common-trade", { province: p1, value: 4 }),
    ],
  });
  add(527, "league-joined", {
    ...town,
    realms: [1, 0],
    settlements: [0],
    causes: [cond("common-trade", { province: p1, realm: 1, value: 4 })],
  });
  add(528, "league-parted", {
    ...town,
    realms: [1],
    settlements: [1, 0],
    causes: [cond("long-peace", { realm: 1, value: 71 })],
  });
  add(529, "head-chosen", {
    province: p1,
    realms: [1],
    causes: [cond("term-over", { realm: 1, value: 0 })],
    subjects: [
      { kind: "character", id: 1 },
      { kind: "character", id: 0 },
    ],
  });
  add(530, "temple-founded", {
    ...town,
    realms: [1, 0],
    peoples: [1],
    settlements: [1],
    causes: [
      cond("holy-site", { province: p1, value: 0 }),
      cond("other-faith", { realm: 0, value: 0 }),
      cond("hegemony", { province: p1, realm: 1, value: 61 }),
    ],
    subjects: [
      { kind: "character", id: 1 },
      { kind: "religion", id: 0 },
    ],
  });

  // A chronicle that ruler 1 wrote, of which one copy burned and one is left.
  const books: Book[] = [
    {
      id: 0,
      kind: "chronicle",
      author: 1,
      year: 531,
      settlement: 1,
      about: { kind: "realm", id: 1 },
      form: 0,
      words: [],
      copies: [{ settlement: 1, from: 531, until: 532 }],
      lost: -1,
    },
  ];
  add(531, "book-written", {
    ...town,
    realms: [1],
    settlements: [1],
    causes: [cond("school", { province: p1, realm: 1, value: 0 })],
    subjects: [
      { kind: "character", id: 1 },
      { kind: "book", id: 0 },
    ],
  });
  books[0]!.lost = add(532, "library-burned", {
    ...town,
    settlements: [1],
    effects: [{ kind: "books", settlement: 1, burned: 4, lost: [0] }],
    subjects: [{ kind: "book", id: 0 }],
  }).id;

  const rules = { province: p1, realms: [1] };
  add(533, "accident", {
    ...rules,
    causes: [cond("ford", { province: p1, realm: 1, value: 0 })],
    subjects: [{ kind: "character", id: 3 }],
  });
  add(534, "murder", {
    ...rules,
    causes: [cond("ambition", { realm: 1, value: 1 })],
    subjects: [
      { kind: "character", id: 3 },
      { kind: "character", id: 1 },
    ],
    actor: 1,
  });
  add(535, "abdication", {
    ...rules,
    causes: [cond("old-age", { realm: 1, value: 3 })],
    subjects: [
      { kind: "character", id: 3 },
      { kind: "landmark", id: 0 },
    ],
  });
  const taken = add(536, "ruler-captured", {
    ...rules,
    realms: [1, 0],
    wars: [0],
    causes: [{ kind: "event", event: 14 }],
    effects: [{ kind: "regent", realm: 1, character: 1 }],
    subjects: [
      { kind: "character", id: 3 },
      { kind: "character", id: 1 },
    ],
  });
  add(539, "ruler-freed", {
    ...rules,
    realms: [1, 0],
    causes: [cond("ransom", { realm: 1, value: 4 }), { kind: "event", event: taken.id }],
    effects: [{ kind: "regent", realm: 1, character: -1 }],
    subjects: [
      { kind: "character", id: 3 },
      { kind: "character", id: 1 },
    ],
  });

  // A sword made for ruler 1, that went from hand to hand and came to lie in the ground.
  const treasure: Treasure = {
    ...{ id: 0, kind: "sword", nameId: 0, good: -1, made: 540, settlement: 1 },
    about: { kind: "character", id: 1 },
    ...{ stays: [], ended: -1 },
  };
  const by = (type: EventType): Cause => ({
    kind: "event",
    event: events.find((e) => e.type === type)!.id,
  });
  const moves: [EventType, TreasureWay | null, Cause, Subject[]][] = [
    ["treasure-made", "made", { kind: "event", event: 14 }, [{ kind: "character", id: 1 }]],
    ["treasure-taken", "raid", by("raid"), []],
    ["treasure-given", "bride", by("royal-marriage"), [{ kind: "character", id: 2 }]],
    ["treasure-sold", "sale", cond("ruler-trait", { realm: 0, value: 1 }), []],
    ["treasure-stolen", null, cond("thieves", { province: p1, realm: 1, value: 0 }), []],
    ["treasure-found", "found", { kind: "event", event: taken.id }, []],
    ["treasure-lost", null, { kind: "event", event: 14 }, []],
  ];
  moves.forEach(([type, how, cause, others], i) => {
    const year = 540 + i;
    const { id } = add(year, type, {
      ...town,
      realms: type === "treasure-made" ? [1] : [1, 0],
      settlements: how === null || i === 0 ? [1] : [1, 0],
      causes: [cause],
      subjects: [{ kind: "treasure", id: 0 }, ...others],
    });
    const last = treasure.stays.at(-1);
    if (last !== undefined && last.until < 0) last.until = year;
    if (how !== null)
      treasure.stays.push({
        ...{ settlement: i % 2, how, event: id, from: year },
        ...{ until: -1, religion: -1 },
      });
  });

  add(570, "lands-met", {
    province: p1,
    realms: [0, 1],
    peoples: [1],
    settlements: [0],
    provinces: [p0, p1],
    causes: [cond("sea-crossing", { province: p0, realm: 0, people: 0, value: 1240 })],
  });

  // The reigns on realm 1: ruler 0 until his death in 300, his son 1 until his uncle 3 seizes the
  // throne in 310.
  const reign = (id: number, ruler: number, start: number, end: number): Reign => ({
    id,
    realm: 1,
    ruler,
    start,
    end,
    how: id === 2 ? "usurpation" : "election",
    out: end < 0 ? "" : id === 1 ? "deposed" : "died",
    regent: -1,
    regencyEnd: -1,
    dynasty: -1,
  });
  const reigns = [reign(0, 0, 250, 300), reign(1, 1, 300, 310), reign(2, 3, 310, -1)];

  const byType = {} as Record<EventType, HistoryEvent>;
  for (const e of events) byType[e.type] ??= e;
  const history = {
    ...base.society.history,
    events: new LooseEvents(events),
    realms,
    settlements,
    wars,
    characters: new ObjectList(characters),
    reigns,
    dynasties,
    routes,
    epidemics,
    innovations: base.society.history.innovations,
    landmarks,
    books,
    treasures: [treasure],
    sources,
    crafts,
    roads: [
      {
        id: 0,
        good: "silk" as const,
        begun: 434,
        ended: -1,
        courses: [{ year: 434, stops: [0, 1] }],
      },
    ],
  };
  return { world: { ...base, society: { ...base.society, history } }, byType, lonePeace };
}

describe("displayName", () => {
  it("calls the world the known world", () => {
    expect(displayName(worlds[0]!, { kind: "world", id: 0 }, 0)).toBe("The known world");
  });

  it("gives a realm the form of its government at the year", () => {
    const { world } = fixture(worlds[0]!);
    const text = world.society.names[world.society.history.realms[0]!.nameId]!.text;
    const at = (year: number): string => displayName(world, { kind: "realm", id: 0 }, year);
    expect(at(120)).toBe(`Chiefdom of ${text}`);
    expect(at(139)).toBe(`Chiefdom of ${text}`);
    expect(at(140)).toBe(`Kingdom of ${text}`);
    expect(at(259)).toBe(`Kingdom of ${text}`);
    expect(at(260)).toBe(`${text} Empire`);
    expect(at(300)).toBe(`${text} Empire`);
    const other = world.society.names[world.society.history.realms[1]!.nameId]!.text;
    expect(displayName(world, { kind: "realm", id: 1 }, 269)).toBe(`Kingdom of ${other}`);
    expect(displayName(world, { kind: "realm", id: 1 }, 270)).toBe(`City of ${other}`);
  });

  it("agrees with stateAt on every realm and year of real worlds", () => {
    const named = (text: string): string[] => [
      `Chiefdom of ${text}`,
      `Kingdom of ${text}`,
      `${text} Empire`,
      `City of ${text}`,
      `${text} Horde`,
    ];
    let checked = 0;
    for (const world of worlds) {
      const h = world.society.history;
      for (const realm of h.realms) {
        const text = world.society.names[realm.nameId]!.text;
        for (let year = realm.founded; year <= h.years; year += 13) {
          const form = stateAt(h, year).realmGovernment[realm.id]!;
          const said = displayName(world, { kind: "realm", id: realm.id }, year);
          expect(said).toBe(named(text)[form]);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("gives a language an 'Old' only once a daughter people exists", () => {
    const base = worlds[0]!;
    const parent = base.society.languages[0]!;
    const daughter = { ...parent, id: base.society.languages.length, parent: parent.id, born: 100 };
    const people = {
      ...base.society.peoples[0]!,
      id: base.society.peoples.length,
      languageId: daughter.id,
      parent: 0,
      founded: 100,
    };
    const world: World = {
      ...base,
      society: {
        ...base.society,
        languages: [...base.society.languages, daughter],
        peoples: [...base.society.peoples, people],
      },
    };
    const text = base.society.names[parent.nameId]!.text;
    const at = (id: number, year: number): string =>
      displayName(world, { kind: "language", id }, year);
    expect(at(parent.id, 99)).toBe(text);
    expect(at(parent.id, 100)).toBe(`Old ${text}`);
    expect(at(parent.id, 400)).toBe(`Old ${text}`);
    expect(at(daughter.id, 400)).toBe(text);
    // A language nobody descends from is never old.
    const lone = base.society.languages.find(
      (l) => l.id !== parent.id && !base.society.languages.some((d) => d.parent === l.id),
    )!;
    expect(at(lone.id, 400)).toBe(base.society.names[lone.nameId]!.text);
  });

  it("names a war with its two realms and its years", () => {
    const { world } = fixture(worlds[0]!);
    const a = displayName(world, { kind: "realm", id: 0 }, 205);
    const b = displayName(world, { kind: "realm", id: 1 }, 205);
    expect(displayName(world, { kind: "war", id: 0 }, 205)).toBe(
      `the war between the ${a} and the ${b} (200-205)`,
    );
    expect(displayName(world, { kind: "war", id: 0 }, 202)).toContain("(from 200)");
  });

  it("names settlements, provinces, peoples, features and events from the record", () => {
    const world = worlds[0]!;
    const s = world.society;
    const f = s.features;
    expect(
      displayName(world, { kind: "province", id: f.province.findIndex((n) => n >= 0) }, 0),
    ).toBe(s.names[f.province.find((n) => n >= 0)!]!.text);
    expect(displayName(world, { kind: "people", id: 0 }, 0)).toBe(
      s.names[s.peoples[0]!.nameId]!.text,
    );
    const lake = f.lake.findIndex((n) => n >= 0);
    if (lake >= 0)
      expect(displayName(world, { kind: "lake", id: lake }, 0)).toBe(s.names[f.lake[lake]!]!.text);
    const river = f.river.findIndex((n) => n >= 0);
    if (river >= 0)
      expect(displayName(world, { kind: "river", id: river }, 0)).toBe(
        s.names[f.river[river]!]!.text,
      );
    const land = f.landmass.findIndex((n) => n >= 0);
    expect(displayName(world, { kind: "landmass", id: land }, 0)).toBe(
      s.names[f.landmass[land]!]!.text,
    );
    const unnamed = f.river.findIndex((n) => n < 0);
    if (unnamed >= 0)
      expect(displayName(world, { kind: "river", id: unnamed }, 0)).toBe("an unnamed river");
  });
});

describe("glossLine", () => {
  it("gives the meaning in the language, 'Old' only while a daughter exists", () => {
    const world = worlds[0]!;
    const record = world.society.names.find((n) => n.kind === "province")!;
    const language = displayName(world, { kind: "language", id: record.languageId }, 400);
    expect(glossLine(world, record.id, 400)).toBe(`'${record.gloss}' in ${language}`);
    for (const r of world.society.names) {
      expect(glossLine(world, r.id, 0)).toMatch(/^'.+' in .+$/);
    }
  });
});

describe("describeEvent", () => {
  it("covers every event type, in a sentence of its own", () => {
    const { world, byType } = fixture(worlds[0]!);
    for (const type of Object.keys(EVENT_TYPES) as EventType[]) {
      const e = byType[type];
      expect(e, type).toBeDefined();
      const parts = describeEvent(world, e);
      const text = describePlain(world, e);
      expect(text, type).toBe(textOf(parts));
      expect(text.length, type).toBeGreaterThan(20);
      expect(text[0], type).toMatch(/[A-Z]/);
      expect(text, type).toMatch(/\.$/);
    }
  });

  it("covers every event type on the real worlds too", () => {
    const seen = new Set<EventType>();
    for (const world of worlds) {
      for (const e of world.society.history.events) {
        seen.add(e.type);
        expect(describePlain(world, e)).toMatch(/^[A-Z].*\.$/);
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(10);
  });

  it("links only the event's own place, participants and causes, with the display name as text", () => {
    const { world, byType } = fixture(worlds[0]!);
    const fixtures = Object.values(byType);
    const real = worlds.flatMap((w) => w.society.history.events.map((e) => ({ world: w, e })));
    const all = [...fixtures.map((e) => ({ world, e })), ...real];
    let links = 0;
    for (const { world: w, e } of all) {
      const ok = allowed(e);
      for (const part of linksOf(describeEvent(w, e))) {
        expect(
          ok.has(`${part.ref.kind}:${part.ref.id}`),
          `${e.type} links ${part.ref.kind}:${part.ref.id}`,
        ).toBe(true);
        // A war is worded "the war" (and its years), its realms having just been named; a realm
        // is named as it stood just before the event.
        if (part.ref.kind === "war") {
          // The short form, or the full name where a sentence names one realm only.
          const full = displayName(w, part.ref, e.year);
          if (part.text !== full) {
            expect(part.text).toMatch(
              /^the (holy )?war( for .+| of independence)?( \(\d+-\d+\))?$/,
            );
          }
        } else expect(part.text).toBe(displayName(w, part.ref, e.year, e.id));
        links++;
      }
    }
    expect(links).toBeGreaterThan(100);
  });

  it("puts the article before every realm title in a sentence", () => {
    const { world, byType } = fixture(worlds[0]!);
    const all = [
      ...Object.values(byType).map((e) => ({ world, e })),
      ...worlds[0]!.society.history.events.map((e) => ({ world: worlds[0]!, e })),
    ];
    let checked = 0;
    for (const { world: w, e } of all) {
      const variants = [e, ...[1, 2, 3].map((id) => ({ ...e, id: e.id + id * 1000 }))];
      for (const v of variants) {
        const text = describePlain(w, v);
        for (const realm of w.society.history.realms) {
          const title = displayName(w, { kind: "realm", id: realm.id }, v.year, v.id);
          for (let at = text.indexOf(title); at >= 0; at = text.indexOf(title, at + 1)) {
            expect(text.slice(Math.max(0, at - 4), at).toLowerCase(), text).toBe("the ");
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  it("reads a peace with one realm as a realm left alone, and one with two as realms", () => {
    const { world, byType, lonePeace } = fixture(worlds[0]!);
    for (let id = 0; id < IDS; id++) {
      const lone = describePlain(world, { ...lonePeace, id });
      expect(lone).not.toMatch(/realms of|laid down their arms/);
      expect(lone).toMatch(/other side (had fallen|gone)/);
      expect(lone).toMatch(/no rival left|made peace/);
      expect(lone).toMatch(/the war \(/);
      expect(lone).not.toContain("(also named");
      const pair = describePlain(world, { ...byType.peace, id });
      expect(pair).toMatch(/realms of/);
    }
    // The cause is the fall that ended the war.
    expect(textOf(describeCause(world, lonePeace.causes[0]!, 300))).toContain("fall of a realm");
  });

  it("takes a realm's people from the record, never from the order of the event's peoples", () => {
    const { world, byType } = fixture(worlds[0]!);
    // Realm 0's people (0) second: a capital move keeps the appositive, battles no longer do.
    const swapped = { ...byType["capital-moved"], peoples: [1, 0] };
    const checkEvent = (w: World, e: HistoryEvent): number => {
      let n = 0;
      for (let id = 0; id < 4; id++) {
        const sentence = describeEvent(w, { ...e, id: e.id + id * 1000 });
        sentence.forEach((part, i) => {
          if (typeof part === "string" || !("ref" in part) || part.ref.kind !== "realm") return;
          const next = sentence[i + 1];
          if (
            typeof next !== "string" ||
            !/^(, a realm of the |, the realm of the | of the )$/.test(next)
          )
            return;
          const people = sentence[i + 2];
          const link = typeof people === "string" || !("ref" in people!) ? null : people.ref;
          expect(link?.kind ?? null).toBe("people");
          const linked = link?.id ?? -1;
          expect(linked, describePlain(w, e)).toBe(w.society.history.realms[part.ref.id]!.people);
          n++;
        });
      }
      return n;
    };
    expect(checkEvent(world, swapped)).toBeGreaterThan(0);
    let phrases = 0;
    for (const w of worlds) for (const e of w.society.history.events) phrases += checkEvent(w, e);
    for (const e of Object.values(byType)) phrases += checkEvent(world, e);
    // Battles no longer carry the appositive, so fewer events do.
    expect(phrases).toBeGreaterThan(20);
  });

  it("keeps the appositive's commas with it, with the realm's people named or not", () => {
    const { world, byType, lonePeace } = fixture(worlds[0]!);
    const verbs =
      /^(took|moved|defeated|won|came|had|made|passed|left|fell|declared|went|held|changed)\b/;
    const render = (e: HistoryEvent, withPeople: boolean): void => {
      // Without the people, the realms' own peoples are not among the participants.
      const own = new Set(world.society.history.realms.map((r) => r.people));
      const v = withPeople ? e : { ...e, peoples: e.peoples.filter((p) => !own.has(p)) };
      for (let id = 0; id < IDS; id++) {
        const sentence = describeEvent(world, { ...v, id });
        const text = textOf(sentence);
        const note = `${e.type} ${withPeople ? "with" : "without"} people: ${text}`;
        expect(text, note).not.toMatch(/, ,|,,| ,| {2}|,\.|,;/);
        sentence.forEach((part, i) => {
          if (typeof part === "string" || !("ref" in part) || part.ref.kind !== "realm") return;
          const next = sentence[i + 1];
          if (typeof next !== "string" || !next.startsWith(", ")) return;
          // A comma right after the realm opens an appositive, never a bare verb.
          expect(next.slice(2), note).not.toMatch(verbs);
        });
        if (!withPeople) expect(text, note).not.toMatch(/a realm of|the realm of/);
      }
    };
    for (const e of [...Object.values(byType), lonePeace]) {
      render(e, true);
      render(e, false);
    }
    // A few exact sentences: the people clause comes with both its commas, or not at all.
    const k = (id: number): string => displayName(world, { kind: "realm", id: 0 }, 150, id);
    const people = world.society.names[world.society.peoples[0]!.nameId]!.text;
    const moved = ids.map((id) => describePlain(world, { ...byType["capital-moved"], id }));
    expect(
      moved.some((t, id) =>
        t.startsWith(`The ${k(id)}, the realm of the ${people}, moved its capital`),
      ),
    ).toBe(true);
    const bare = { ...byType["capital-moved"], peoples: [] };
    const movedBare = ids.map((id) => describePlain(world, { ...bare, id }));
    expect(movedBare.some((t, id) => t.startsWith(`The ${k(id)} moved its capital`))).toBe(true);
    expect(movedBare.some((t, id) => t.startsWith(`The seat of the ${k(id)} passed to`))).toBe(
      true,
    );
  });

  it("names each realm by the government in force just before the event, in every event of a tiny world", () => {
    const world = worlds[0]!;
    const history = world.society.history;
    let checked = 0;
    for (const e of history.events) {
      for (const part of linksOf(describeEvent(world, e))) {
        if (part.ref.kind !== "realm") continue;
        const form = governmentBefore(history, part.ref.id, e.id);
        const name = world.society.names[history.realms[part.ref.id]!.nameId]!.text;
        const title = [
          `Chiefdom of ${name}`,
          `Kingdom of ${name}`,
          `${name} Empire`,
          `City of ${name}`,
          `${name} Horde`,
          `League of ${name}`,
          `Holy City of ${name}`,
          `Haven of ${name}`,
        ][form];
        expect(part.text, `${e.type} ${e.id}`).toBe(title);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
    // A government change names the realm as it was, and says what it became.
    const change = history.events.find((e) => e.type === "government-changed")!;
    const text = describePlain(world, change);
    const before = governmentBefore(history, change.realms[0]!, change.id);
    expect(text).toMatch(
      before === 0 ? /Chiefdom of/ : before === 1 ? /Kingdom of/ : /Empire|City of/,
    );
    expect(text).not.toMatch(/took the form|having been/);
  });

  it("never names the same realm twice in a sentence, in every event of a tiny world", () => {
    for (const world of worlds) {
      for (const e of world.society.history.events) {
        const seen = new Set<string>();
        for (const part of linksOf(describeEvent(world, e))) {
          if (part.ref.kind !== "realm") continue;
          expect(seen.has(String(part.ref.id)), describePlain(world, e)).toBe(false);
          seen.add(String(part.ref.id));
        }
      }
    }
  });

  const WAR_TYPES = ["war-declared", "peace", "battle", "province-conquered"] as const;

  it("says 'the war' only after the realms of the sentence, in every pattern of the war types", () => {
    const { world, byType, lonePeace } = fixture(worlds[0]!);
    const check = (w: World, e: HistoryEvent): number => {
      const parts = describeEvent(w, e);
      const links = linksOf(parts);
      const firstRealm = links.findIndex((l) => l.ref.kind === "realm");
      let n = 0;
      links.forEach((l, i) => {
        if (
          l.ref.kind !== "war" ||
          !l.text.startsWith("the war") ||
          l.text.startsWith("the war between")
        ) {
          return;
        }
        expect(firstRealm, describePlain(w, e)).toBeGreaterThanOrEqual(0);
        expect(i, describePlain(w, e)).toBeGreaterThan(firstRealm);
        n++;
      });
      return n;
    };
    let short = 0;
    for (const e of [...WAR_TYPES.map((t) => byType[t]), lonePeace]) {
      for (let id = 0; id < IDS; id++) short += check(world, { ...e, id });
    }
    for (const w of worlds) {
      for (const e of w.society.history.events) {
        if ((WAR_TYPES as readonly string[]).includes(e.type)) short += check(w, e);
      }
    }
    expect(short).toBeGreaterThan(50);
  });

  it('names the realms of a battle, never "a realm of the" either', () => {
    const { world, byType } = fixture(worlds[0]!);
    const battles = [
      ...Array.from({ length: IDS }, (_, id) => ({ w: world, e: { ...byType.battle, id } })),
      ...worlds.flatMap((w) =>
        w.society.history.events.filter((e) => e.type === "battle").map((e) => ({ w, e })),
      ),
    ];
    expect(battles.length).toBeGreaterThan(20);
    for (const { w, e } of battles) {
      const plain = describePlain(w, e);
      expect(plain).not.toMatch(/\b(a|the) realms? of\b/);
      for (const r of e.realms) {
        expect(plain).toContain(displayName(w, { kind: "realm", id: r }, e.year, e.id));
      }
    }
  });

  it('calls a war by its goal, never a bare "in the war"', () => {
    const { world, byType, lonePeace } = fixture(worlds[0]!);
    const all = [
      ...[...Object.values(byType), lonePeace].flatMap((e) =>
        Array.from({ length: IDS }, (_, id) => ({ w: world, e: { ...e, id } })),
      ),
      ...worlds.flatMap((w) => w.society.history.events.map((e) => ({ w, e }))),
    ];
    for (const { w, e } of all) {
      expect(describePlain(w, e)).not.toMatch(/\bin the war(?! (for|of) )/);
    }
    // The fixture's war is for one province: "the war for X".
    const goal = displayName(
      world,
      { kind: "province", id: world.society.history.wars[0]!.goal[0]! },
      201,
    );
    expect(describePlain(world, byType.battle)).toContain(`the war for ${goal}`);
  });

  it("says what a war for goods is fought for, and that the land was won with it", () => {
    const { world, byType } = fixture(worlds[0]!);
    const h = world.society.history;
    const war = { ...h.wars[0]!, goalKind: "goods" as const, good: GOOD.silver };
    const land = war.goal[0]!;
    const place = displayName(world, { kind: "province", id: land }, 200);
    const tell = (type: "war-declared" | "battle" | "province-conquered", spent: number) => {
      const sources = [{ id: 0, good: "silver" as const, provinces: [land], found: 20, spent }];
      const history = { ...h, wars: [war], sources };
      const w = { ...world, society: { ...world.society, history } };
      return Array.from({ length: IDS }, (_, id) => describePlain(w, { ...byType[type], id }));
    };
    for (const s of tell("war-declared", -1)) expect(s).toContain(`the silver of ${place}`);
    for (const s of tell("battle", -1)) expect(s).toContain(`the war for the silver of ${place}`);
    const won = (s: string): boolean => s.includes(`${place} and its silver`);
    expect(tell("province-conquered", -1).some(won)).toBe(true);
    // The mine gave out while they fought.
    expect(tell("province-conquered", 203).some(won)).toBe(false);
  });

  it("names a war's goal in at most three provinces, and a wider goal as borderlands", () => {
    const { world, byType } = fixture(worlds[0]!);
    const named = [...world.society.features.province]
      .map((n, i) => (n >= 0 ? i : -1))
      .filter((i) => i >= 0);
    expect(named.length).toBeGreaterThanOrEqual(5);
    for (const n of [3, 5]) {
      const goal = named.slice(0, n);
      for (let id = 100; id < 112; id++) {
        const e = { ...byType["war-declared"], id, province: goal[0]!, provinces: goal };
        const parts = describeEvent(world, e);
        const shown = linksOf(parts).filter((l) => l.ref.kind === "province");
        const plain = textOf(parts);
        expect(plain).not.toMatch(/other provinces?/);
        if (n <= 3) expect(shown.length, plain).toBe(n);
        else {
          expect(shown.length, plain).toBe(1);
          const place = displayName(world, { kind: "province", id: goal[0]! }, e.year);
          expect(plain).toContain(`the borderlands of ${place}`);
        }
      }
    }
    for (const w of worlds) {
      for (const e of w.society.history.events) {
        if (e.type !== "war-declared") continue;
        const shown = linksOf(describeEvent(w, e)).filter((l) => l.ref.kind === "province");
        expect(shown.length).toBeLessThanOrEqual(3);
      }
    }
  });

  it("names the rulers of a succession or a usurpation by their regnal names", () => {
    let numbered = 0;
    for (const w of worlds) {
      for (const e of w.society.history.events) {
        if (e.type !== "succession" && e.type !== "usurpation") continue;
        const plain = describePlain(w, e);
        for (const s of e.subjects.slice(0, 2)) {
          const name = rulerName(w, s.id, e.realms[0]!, e.year);
          expect(plain, plain).toContain(name);
          if (/ [IVXL]+$/.test(name)) numbered++;
        }
      }
    }
    expect(numbered).toBeGreaterThan(0);
  });

  it("gives an epidemic's toll as a rounded share of the known world, or as a count when small", () => {
    const { world, byType } = fixture(worlds[0]!);
    const h = world.society.history;
    const cases: [number, string][] = [
      [700_000, "about a third of the people of the known world"],
      [400_000, "about a fifth of the people of the known world"],
      [123_456, "about one in twenty of the people of the known world"],
      [3_000, "about 3,000 people in two realms"],
    ];
    for (const [deaths, words] of cases) {
      const epidemics = [{ ...h.epidemics[0]!, deaths }];
      const w = { ...world, society: { ...world.society, history: { ...h, epidemics } } };
      for (let id = 0; id < IDS; id++) {
        expect(describePlain(w, { ...byType["epidemic-ended"], id })).toContain(words);
      }
    }
  });

  it("tells every war-declared, peace, battle and conquest sentence in at most 220 characters", () => {
    const { world, byType, lonePeace } = fixture(worlds[0]!);
    let checked = 0;
    for (const e of [...WAR_TYPES.map((t) => byType[t]), lonePeace]) {
      for (let id = 0; id < IDS; id++) {
        const text = describePlain(world, { ...e, id });
        expect(text.length, text).toBeLessThanOrEqual(220);
        checked++;
      }
    }
    for (const w of worlds) {
      for (const e of w.society.history.events) {
        if (!(WAR_TYPES as readonly string[]).includes(e.type)) continue;
        // Every pattern of the type, for this event's own people and places.
        for (let id = 0; id < 3; id++) {
          const text = describePlain(w, { ...e, id: e.id * 3 + id });
          expect(text.length, text).toBeLessThanOrEqual(220);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it("never needs the '(also named' safeguard on a real world or the fixture", () => {
    const { world, byType, lonePeace } = fixture(worlds[0]!);
    for (const e of [...Object.values(byType), lonePeace]) {
      for (let id = 0; id < IDS; id++) {
        expect(describePlain(world, { ...e, id })).not.toContain("(also named");
      }
    }
    for (const w of worlds) {
      for (const e of w.society.history.events) {
        expect(describePlain(w, e), e.type).not.toContain("(also named");
      }
    }
  });

  it("a war's years are year parts outside its link", () => {
    let seen = 0;
    for (const w of worlds) {
      for (const e of w.society.history.events) {
        const war = e.type === "peace" ? w.society.history.wars[e.wars[0] ?? -1] : undefined;
        if (war === undefined || war.ended < 0) continue;
        const sentence = describeEvent(w, e);
        const link = linksOf(sentence).find((l) => l.ref.kind === "war" && l.ref.id === war.id);
        expect(link?.text, describePlain(w, e)).toBe("the war");
        expect(sentence.filter(isYearPart).map((p) => p.year)).toEqual([war.started, war.ended]);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("the plain sentence is unchanged", () => {
    // A digest of every plain sentence of the fixture and the three worlds. Only a change that is
    // meant to reword them, or to make other worlds, updates it.
    const { world, byType, lonePeace } = fixture(worlds[0]!);
    const hash = createHash("sha256");
    for (const e of [...Object.values(byType), lonePeace]) {
      for (let id = 0; id < IDS; id++) hash.update(describePlain(world, { ...e, id }) + "\n");
    }
    for (const w of worlds) {
      for (const e of w.society.history.events) hash.update(describePlain(w, e) + "\n");
    }
    expect(hash.digest("hex")).toBe(
      "a082bbf351737a7d4498a7d0f9a4d832b00dfd05e5f76a06649784fa2c32f60f",
    );
  });

  it("names every participant in the plain sentence", () => {
    const { world, byType } = fixture(worlds[0]!);
    const real = worlds.flatMap((w) => w.society.history.events.map((e) => ({ world: w, e })));
    const all = [...Object.values(byType).map((e) => ({ world, e })), ...real];
    for (const { world: w, e } of all) {
      const plain = describePlain(w, e);
      const links = linksOf(describeEvent(w, e));
      for (const ref of participants(e)) {
        if (ref.kind === "war") {
          expect(links.some((l) => l.ref.kind === "war" && l.ref.id === ref.id)).toBe(true);
          continue;
        }
        expect(plain, `${e.type}: ${ref.kind} ${ref.id}`).toContain(
          displayName(w, ref, e.year, e.id),
        );
      }
    }
  });

  it("has 2 to 7 wordings per type, picked by the event id, and the same words for the same event", () => {
    const { world, byType } = fixture(worlds[0]!);
    for (const type of Object.keys(EVENT_TYPES) as EventType[]) {
      const e = byType[type];
      const variants = new Set<string>();
      for (let id = 100; id < 300; id++) variants.add(describePlain(world, { ...e, id }));
      expect(variants.size, type).toBeGreaterThanOrEqual(2);
      expect(variants.size, type).toBeLessThanOrEqual(7);
      expect(describePlain(world, e)).toBe(describePlain(world, e));
    }
  });

  it("uses none of the banned words, in the sentences or in the source", () => {
    const { world, byType } = fixture(worlds[0]!);
    for (const e of Object.values(byType)) {
      for (let id = 0; id < IDS; id++) {
        const variant = { ...e, id };
        expect(describePlain(world, variant)).not.toMatch(BANNED);
        for (const c of e.causes)
          expect(textOf(describeCause(world, c, e.year))).not.toMatch(BANNED);
      }
    }
    for (const w of worlds) {
      for (const e of w.society.history.events) expect(describePlain(w, e)).not.toMatch(BANNED);
    }
    for (const file of ["describe", "wordings", "writer"]) {
      const url = new URL(`../../src/text/${file}.ts`, import.meta.url);
      expect(readFileSync(fileURLToPath(url), "utf8"), file).not.toMatch(BANNED);
    }
  });

  it("states only what the record holds: the new form of a government, the outcome of a war", () => {
    const { world, byType } = fixture(worlds[0]!);
    const kingdom = describePlain(world, byType["government-changed"]);
    expect(kingdom).toMatch(/[Cc]hiefdom/);
    expect(kingdom).toMatch(/kingdom/);
    const grew = describePlain(world, byType["settlement-grew"]);
    expect(grew).toMatch(/town/);
    const declined = describePlain(world, byType["settlement-declined"]);
    expect(declined).toMatch(/village/);
    const peace = describePlain(world, byType.peace);
    expect(peace).toMatch(/victory for the attacker|the former had won|won the war/);
  });
});

describe("describeCause", () => {
  it("describes every condition code, linking only what the cause names", () => {
    const { world } = fixture(worlds[0]!);
    const p = world.society.features.province.findIndex((n) => n >= 0);
    for (const code of Object.keys(CONDITION_CODES) as ConditionCode[]) {
      for (const [province, realm, people] of [
        [p, 0, 0],
        [-1, -1, -1],
        [p, -1, 0],
        [-1, 1, -1],
      ] as const) {
        // The value of a school is its landmark, that of a book the book, and so on.
        const isId =
          [
            "school",
            "learned-from-book",
            "market-moved",
            "by-way-of",
            "undersold",
            "rule-wanted",
            "rule-refused",
            "faith-asks",
            "good-wanted",
          ].includes(code) ||
          ["secret-married", "craft-land", "good-gone", "thieves"].includes(code) ||
          ["great-road", "stargazers", "portage"].includes(code) ||
          code.startsWith("craftsmen");
        const value = isId ? 0 : 3.5;
        const cause: Cause = { kind: "condition", code, province, realm, people, value };
        const parts = describeCause(world, cause, 205);
        const text = textOf(parts);
        expect(text.length, code).toBeGreaterThan(5);
        expect(text).not.toMatch(BANNED);
        expect(text).not.toMatch(/undefined|NaN|-1/);
        for (const link of linksOf(parts)) {
          const own: Partial<Record<EntityKind, number>> = {
            ...{ province, realm, people },
            ...{ landmark: value, book: value, settlement: value, character: value },
            treasure: value,
            road: value,
          };
          // A portage leads to another province, which is its value.
          const isFar = code === "portage" && link.ref.id === value;
          expect(link.ref.id, code).toBe(isFar ? value : own[link.ref.kind]);
          expect(link.text).toBe(displayName(world, link.ref, 205));
        }
      }
    }
  });

  it("describes an earlier event by a link to it", () => {
    const { world } = fixture(worlds[0]!);
    const parts = describeCause(world, { kind: "event", event: 14 }, 205);
    const links = linksOf(parts);
    expect(links).toHaveLength(1);
    expect(links[0]!.ref).toEqual({ kind: "event", id: 14 });
    expect(textOf(parts)).toContain("battle");
    expect(textOf(parts)).toContain("Year 201");
  });

  it("describes the causes of every real event", () => {
    for (const w of worlds) {
      for (const e of w.society.history.events) {
        for (const c of e.causes)
          expect(textOf(describeCause(w, c, e.year)).length).toBeGreaterThan(5);
      }
    }
  });
});
