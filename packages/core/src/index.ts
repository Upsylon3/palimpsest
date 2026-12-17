export { GENERATOR_VERSION } from "./version.js";
export { resolveSettings, SettingsError, SIZE_TABLE } from "./world/settings.js";
export type { ResolvedSettings, WorldSettingsInput, WorldSize } from "./world/settings.js";
export { generateWorld, knownWorldArea } from "./world/generate.js";
export { geographyDigest, worldDigest } from "./world/digest.js";
export { checkGeographyInvariants } from "./world/invariants.js";
export { STAGES } from "./world/types.js";
export type {
  Geography,
  InvariantViolation,
  ProgressEvent,
  StageId,
  World,
} from "./world/types.js";
export { computeLand, Resource } from "./land/land.js";
export type { Land } from "./land/land.js";
export {
  computeProvinces,
  travelCost,
  MAX_SEA_LINK_KM,
  PROVINCE_TARGET_KM2,
} from "./provinces/provinces.js";
export type { Province, ProvinceMap } from "./provinces/provinces.js";
export { computeSiteQuality } from "./land/site.js";
export { Biome } from "./biomes/biomes.js";
export type { Plate } from "./terrain/plates.js";
export type { Lake } from "./hydrology/lakes.js";
export type { River } from "./hydrology/rivers.js";
export type { Hydrology } from "./hydrology/hydrology.js";
export type { Landmass, WaterBody } from "./world/regions.js";
export type { MeshData } from "./geometry/mesh.js";
export { meshFromData } from "./geometry/flat-mesh.js";
export { createStreams } from "./rng/streams.js";
export type { StreamFactory } from "./rng/streams.js";
export type { Prng } from "./rng/prng.js";
export {
  CONSONANT_POOL,
  VOWEL_SYSTEMS,
  generatePhonology,
  makeRoot,
} from "./language/phonology.js";
export type { Phonology } from "./language/phonology.js";
export { SPELLINGS, generateOrthography, spell } from "./language/orthography.js";
export type { Orthography } from "./language/orthography.js";
export { generateMorphology } from "./language/morphology.js";
export type { Morphology } from "./language/morphology.js";
export { CONCEPTS, conceptById } from "./language/concepts.js";
export type { Concept } from "./language/concepts.js";
export { generateLanguage } from "./language/lexicon.js";
export type { Language } from "./language/lexicon.js";
export {
  SOUND_CHANGE_LIBRARY,
  applySoundChanges,
  deriveLanguage,
  lexiconDistance,
  normalisedDistance,
} from "./language/sound-change.js";
export type { SoundChange, SoundContext } from "./language/sound-change.js";
export { JARRING, OFFENSIVE } from "./language/blocklist.js";
export {
  LOCAL_REPEAT_KM,
  MAX_SHARED_PLACES,
  NAME_LENGTH,
  NAME_UNIQUENESS,
  coinName,
  countSyllables,
  createNameBook,
  foldName,
  isNameFree,
  languageAdjective,
  namesSharing,
  registerName,
} from "./language/names.js";
export type { NameBook, NameKind, NamePlace, NameRecord, Uniqueness } from "./language/names.js";
export { EventLog } from "./history/log.js";
export {
  SNAPSHOT_INTERVAL,
  createSimContext,
  createSimState,
  createSociety,
  simulateHistory,
} from "./history/simulate.js";
export type { HistorySystem, SimContext, SimState } from "./history/simulate.js";
export {
  GROWTH_RATE,
  createDemographySystem,
  createExpansionSystem,
  effectiveCapacity,
} from "./history/demography.js";
export {
  PEOPLE_PER_SETTLEMENT,
  ROLE_THRESHOLDS,
  abandonSettlement,
  createSettlementIndex,
  createSettlementsSystem,
  foundSettlement,
} from "./history/settlements.js";
export {
  GOVERNMENT,
  GOVERNMENT_RULES,
  JOIN_CHANCE,
  LEVY_SHARE,
  REALM_FOUNDING_CHANCE,
  REALM_MIN_POPULATION,
  createRealmsSystem,
  endRealm,
  foundRealm,
  governmentFor,
  governmentGrew,
  ownedProvinces,
  repairCapital,
  reviewGovernment,
  strengthOf,
} from "./history/realms.js";
export type { GovernmentFacts } from "./history/realms.js";
export { REVOLT_CHANCE, UNREST, createUnrestSystem } from "./history/unrest.js";
export {
  DECLARE_CHANCE,
  YOUNG_REALM_YEARS,
  MOTIVES,
  TERRAIN,
  WAR_RULES,
  battleOdds,
  createWarSystem,
  terrainFactor,
} from "./history/war.js";
export type { WarOptions } from "./history/war.js";
export { SPLIT_KM, createSplitsSystem } from "./history/splits.js";
export {
  BIRTH,
  FOUNDER,
  GIVEN,
  NEW_SPOUSE_AGE_GAP,
  MAX_AGE,
  MORTALITY,
  REGENT_AGE,
  actorOf,
  ageAtDeath,
  createCharacterSystem,
  deathChance,
} from "./history/characters.js";
export {
  OPPOSITE,
  TRAITS,
  TRAIT_EFFECTS,
  TRAIT_FACTOR_RANGE,
  drawTraits,
  traitFactor,
} from "./history/traits.js";
export type { Decision } from "./history/traits.js";
export type { SplitsOptions } from "./history/splits.js";
export {
  LAKE_NAME_MIN_CELLS,
  LANDMASS_NAME_MIN_KM2,
  RIVER_NAME_MIN_CELLS,
  RIVER_NAME_MIN_DISCHARGE,
  featureCounts,
  findRanges,
  landmassQualifies,
  nameFeaturesOnSettling,
  namedLakeIds,
  namedRiverIds,
  seaIds,
} from "./history/features.js";
export type { FeatureCount } from "./history/features.js";
export type { Ranges } from "./history/features.js";
export { INNOVATIONS } from "./history/innovations.js";
export { LANDMARK_KINDS, LANDMARK_STATE, LANDMARK_TITLE } from "./history/landmarks.js";
export {
  EVENT_LABELS,
  FORM_NOUNS,
  characterName,
  displayName,
  epidemicName,
  faithName,
  glossLine,
  houseName,
  innovationName,
  landmarkName,
  nameIsShared,
  placeQualifier,
  reignsOf,
  routeName,
  rulerTitle,
  throneTitle,
  settlementNameAt,
  governmentAt,
  governmentBefore,
  isYearPart,
  yearPart,
} from "./text/entity.js";
export { EPITHET_RULES, epithet, regnalNumber, roman } from "./text/rulers.js";
export type { EntityKind, EntityRef, SentencePart, YearPart } from "./text/entity.js";
export { describeCause, describeEvent, describePlain } from "./text/describe.js";
export { LAW_WORDS, subjectText } from "./text/parts.js";
export { checkHistoryInvariants } from "./history/invariants.js";
export { historyStats } from "./history/stats.js";
export type { HistoryStats } from "./history/stats.js";
export { applyEffects, stateAt } from "./history/state.js";
export type { YearState } from "./history/state.js";
export { ADULT_AGE, SUCCESSION_LAWS, ageAt, aliveAt } from "./history/types.js";
export { eligible, electionScore, heirUnder, lawFor } from "./history/dynasties.js";
export type { Kin } from "./history/dynasties.js";
export { armsKey, blazon, cadetArms, drawArms } from "./history/heraldry.js";
export { MARKET, createMarriageSystem } from "./history/marriage.js";
export {
  FOODS,
  GOOD,
  GOODS,
  NEED,
  SUPPLY,
  WEALTH,
  balance,
  provinceLand,
  provinceNeed,
  provinceSupply,
  wealthFactor,
} from "./history/economy.js";
export type { Good } from "./history/economy.js";
export {
  CLOSE_SHARE,
  MARKET_STEPS,
  NOTABLE_ROUTES,
  PATH,
  ROUTE_MIN,
  ROUTE_MODES,
  SEARCH_SHARE,
  TRADE_INTERVAL,
  allocate,
  createTradeSystem,
  explore,
  graphOf,
  legCost,
  legCosts,
  legsTo,
  marketsOf,
  modeOf,
  pathCost,
  pathScratch,
  routeKey,
  settleRoutes,
  tradeGraph,
  tradeTies,
} from "./history/trade.js";
export type { Flow, Market, RouteBook, TradeGraph, TradeLaws } from "./history/trade.js";
export {
  ALLIANCE,
  RELATION,
  SALE,
  TRIBUTE,
  VASSALAGE,
  createDiplomacySystem,
  relationOf,
  relationScore,
} from "./history/diplomacy.js";
export type { PairFacts, RelationState } from "./history/diplomacy.js";
export { isAbove, vassalsOf } from "./history/treaties.js";
export { DRIVER_CODES, TREATY_KINDS, WAR_GOAL_KINDS, warSides } from "./history/types.js";
export type {
  Arms,
  Charge,
  Difference,
  Ordinary,
  Partition,
  Tincture,
} from "./history/heraldry.js";
export type {
  Cause,
  Character,
  CharacterRole,
  ConditionCode,
  Culture,
  Dynasty,
  Effect,
  EventType,
  FeatureNames,
  GovernmentForm,
  History,
  HistoryEvent,
  Landmark,
  LandmarkKind,
  People,
  Realm,
  Marriage,
  Route,
  RouteMode,
  Reign,
  SettlementRole,
  Settlement,
  Snapshot,
  Society,
  Subject,
  SuccessionLaw,
  SubjectKind,
  Trait,
  War,
  DriverCode,
  Relation,
  Treaty,
  TreatyKind,
  WarGoalKind,
} from "./history/types.js";
export {
  CRADLE_PERCENTILE,
  FOUNDING_POPULATION,
  chooseCradles,
  cradleCount,
  cradleLandmassIds,
  cradleSites,
  foundPeoples,
} from "./peoples/peoples.js";
export type { CradleSites } from "./peoples/peoples.js";
export {
  FARMING_DENSITY,
  cultureFor,
  homelandBiome,
  provinceDensity,
  subsistenceSuits,
} from "./peoples/culture.js";
