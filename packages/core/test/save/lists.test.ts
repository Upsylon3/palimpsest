import { describe, expect, it } from "vitest";
import { Biome } from "../../src/biomes/biomes";
import type { Good } from "../../src/history/economy";
import type { Charge, Difference, Ordinary, Partition, Tincture } from "../../src/history/heraldry";
import { INNOVATIONS } from "../../src/history/innovations";
import { LANDMARK_KINDS, LANDMARK_STATE } from "../../src/history/landmarks";
import {
  CULTURE_TRAITS,
  GOVERNMENT,
  SUCCESSION_LAWS,
  WAR_GOAL_KINDS,
  type Aspect,
  type CharacterRole,
  type ConditionCode,
  type Culture,
  type Effect,
  type Epidemic,
  type EventType,
  type LandmarkKind,
  type Reign,
  type Religion,
  type RouteMode,
  type SubjectKind,
  type SuccessionLaw,
  type Trait,
  type TreatyKind,
  type War,
  type WarGoalKind,
} from "../../src/history/types";
import { Resource } from "../../src/land/land";
import type { NameKind } from "../../src/language/names";
import { EVENT_LABELS } from "../../src/text/entity";
import { TOWN_WORDS } from "../../src/text/writer";

/**
 * The words that worlds saved by 0.4.2 hold, which the code looks up again when it opens them. The
 * type check fails at a word that has been renamed or removed: a world that holds it needs a
 * migration then (CONTRIBUTING.md, "Changing what a world holds"). New words need no entry here
 * until a release has saved worlds with them.
 */
// prettier-ignore
const WORDS = {
  events: [
    "people-founded", "province-settled", "settlement-founded", "settlement-grew",
    "settlement-declined", "settlement-abandoned", "famine", "people-split", "realm-founded",
    "province-joined", "government-changed", "capital-moved", "war-declared", "battle", "peace",
    "province-conquered", "revolt", "realm-fell", "succession", "regency", "usurpation",
    "dynasty-founded", "cadet-branch-founded", "dynasty-extinct", "law-changed", "royal-marriage",
    "realm-inherited", "realm-partitioned", "province-transferred", "route-opened", "route-closed",
    "alliance-formed", "alliance-ended", "vassal-sworn", "vassal-freed", "treaty-signed",
    "treaty-ended", "religion-founded", "religion-schism", "realm-converted", "province-converted",
    "epidemic-began", "epidemic-reached", "epidemic-ended", "culture-shifted",
    "province-assimilated", "settlement-renamed", "innovation-appeared", "innovation-adopted",
    "landmark-begun", "landmark-built", "landmark-damaged", "landmark-rebuilt", "landmark-ruined",
  ],
  causes: [
    "fertile-land", "population-pressure", "sea-crossing", "growth", "decline", "bad-harvest",
    "distance-from-kin", "separated-by-sea", "kinship", "claim-on-kin", "border-dispute",
    "strength-advantage", "grievance", "foreign-rule", "overextension", "lost-capital",
    "ruler-died", "no-heir", "minor-ruler", "ruler-trait", "unrest", "defeat", "law", "ambition",
    "last-of-line", "royal-marriage", "dowry", "inheritance", "partible-law", "surplus", "need",
    "trade-ties", "war-closed-route", "trade-fell", "alliance", "protection", "tribute", "debt",
    "succession-claim", "plague-years", "famine-years", "conquest", "mission", "ruler-faith",
    "zeal", "distance-from-holy-site", "faith-majority", "trade-route", "crowding", "long-rule",
    "coast", "wars-fought", "contact", "suitable-land", "holy-site", "border-threat", "prestige",
    "river-crossing", "port-traffic", "great-reign", "remote-piety", "sacked", "neglect",
  ],
  effects: [
    "owner", "people", "settlement-alive", "settlement-role", "realm-alive", "capital",
    "government", "war-active", "people-alive", "ruler", "regent", "law", "route-active",
    "overlord", "treaty-active", "province-religion", "realm-religion", "epidemic-active",
    "culture", "settlement-name", "innovation", "landmark",
  ],
  warGoals: ["claim", "conquest", "succession", "holy-war", "independence", "revolt"],
  warOutcomes: ["attacker", "defender", "white-peace", "ongoing"],
  treaties: ["peace", "alliance", "vassalage", "tribute", "marriage", "sale"],
  laws: [
    "agnatic-seniority", "agnatic-primogeniture", "male-preference", "partible", "elective",
  ],
  landmarks: [
    "standing-stones", "shrine", "temple", "monastery", "hillfort", "castle", "palace", "walls",
    "bridge", "lighthouse", "tomb",
  ],
  subjects: [
    "character", "dynasty", "religion", "landmark", "route", "treaty", "epidemic", "innovation",
  ],
  traits: [
    "ambitious", "content", "brave", "cautious", "pious", "worldly", "just", "harsh", "generous",
    "greedy", "diligent", "idle",
  ],
  roles: ["ruler", "consort", "kin", "regent", "general", "prophet"],
  reigns: ["founding", "inheritance", "election", "usurpation", "partition", "union"],
  livelihoods: ["farming", "herding", "fishing"],
  routes: ["land", "river", "sea"],
  goods: ["grain", "livestock", "fish", "salt", "ore", "timber", "stone"],
  faiths: ["folk", "prophet", "schism"],
  aspects: [
    "sky", "sun", "moon", "sea", "river", "earth", "harvest", "forest", "mountain", "storm",
    "ancestors", "fire", "light", "law", "mercy",
  ],
  epidemics: ["great", "lesser"],
  names: [
    "people", "language", "settlement", "province", "realm", "landmass", "sea", "lake", "river",
    "given", "dynasty", "religion", "landmark", "range",
  ],
  tinctures: ["or", "argent", "gules", "azure", "vert", "sable", "purpure"],
  ordinaries: ["fess", "pale", "bend", "chevron", "cross", "saltire", "chief", "bordure"],
  partitions: ["plain", "per-pale", "per-fess", "per-bend", "quarterly"],
  charges: [
    "mullet", "crescent", "roundel", "annulet", "lozenge", "cross-crosslet", "tower", "key",
    "stag", "wolf", "bear", "boar", "hawk", "horse", "swan", "fish", "raven", "oak",
  ],
  differences: ["label", "bordure", "canton"],
} satisfies {
  events: EventType[];
  causes: ConditionCode[];
  effects: Effect["kind"][];
  warGoals: WarGoalKind[];
  warOutcomes: War["outcome"][];
  treaties: TreatyKind[];
  laws: SuccessionLaw[];
  landmarks: LandmarkKind[];
  subjects: SubjectKind[];
  traits: Trait[];
  roles: CharacterRole[];
  reigns: Reign["how"][];
  livelihoods: Culture["subsistence"][];
  routes: RouteMode[];
  goods: Good[];
  faiths: Religion["origin"][];
  aspects: Aspect[];
  epidemics: Epidemic["kind"][];
  names: NameKind[];
  tinctures: Tincture[];
  ordinaries: Ordinary[];
  partitions: Partition[];
  charges: Charge[];
  differences: Difference[];
};

/** Each entry of a list with its place, which is the number a world holds for it. */
const placed = (list: readonly string[]): Record<string, number> =>
  Object.fromEntries(list.map((entry, place) => [entry, place]));

describe("worlds saved by 0.4.2", () => {
  it("hold words the code still knows", () => {
    expect(Object.keys(EVENT_LABELS)).toEqual(expect.arrayContaining(WORDS.events));
    expect(LANDMARK_KINDS).toEqual(expect.arrayContaining(WORDS.landmarks));
    expect(WAR_GOAL_KINDS).toEqual(expect.arrayContaining(WORDS.warGoals));
  });

  it("hold numbers that still mean the same: a list they point into only grows at its end", () => {
    expect(placed(TOWN_WORDS)).toMatchObject({ village: 0, town: 1, city: 2 });
    expect(GOVERNMENT).toMatchObject({ chiefdom: 0, kingdom: 1, empire: 2, cityState: 3 });
    expect(placed(SUCCESSION_LAWS)).toMatchObject(placed(WORDS.laws));
    expect(placed(CULTURE_TRAITS)).toMatchObject({ seafaring: 0, martial: 1, mercantile: 2 });
    expect(LANDMARK_STATE).toMatchObject({
      none: 0,
      building: 1,
      standing: 2,
      damaged: 3,
      ruined: 4,
    });
    expect(placed(INNOVATIONS.map((i) => i.id))).toMatchObject({
      "heavy-plough": 0,
      watermill: 1,
      "horse-collar": 2,
      "three-field": 3,
      windmill: 4,
      "mounted-warfare": 5,
      "stone-castle": 6,
      cog: 7,
      "lateen-sail": 8,
      compass: 9,
      astrolabe: 10,
      gunpowder: 11,
      bastion: 12,
      carrack: 13,
    });
    expect(Biome).toMatchObject({
      Ocean: 0,
      Lake: 1,
      Ice: 2,
      Tundra: 3,
      Taiga: 4,
      TemperateForest: 5,
      TemperateGrassland: 6,
      Shrubland: 7,
      Desert: 8,
      Savanna: 9,
      TropicalForest: 10,
      Wetland: 11,
      Alpine: 12,
    });
    expect(Resource).toMatchObject({
      Ore: 1,
      Timber: 2,
      Salt: 4,
      Stone: 8,
      Fish: 16,
      Floodplain: 32,
    });
  });
});
