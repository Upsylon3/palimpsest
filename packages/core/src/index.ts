// What the explorer and the tools use. A module's other exports are for the core and its tests.
export { GENERATOR_VERSION } from "./version.js";
export { worldDigest } from "./world/digest.js";
export { generateWorld, knownWorldArea } from "./world/generate.js";
export { checkGeographyInvariants } from "./world/invariants.js";
export {
  chosenSettings,
  isRound,
  resolveSettings,
  SettingsError,
  SIZE_TABLE,
} from "./world/settings.js";
export type {
  ChosenSettings,
  FlatSize,
  RoundSize,
  WorldSettingsInput,
  WorldSize,
} from "./world/settings.js";
export { STAGES, asFlat } from "./world/types.js";
export type {
  Flat,
  FlatGeography,
  FlatWorld,
  Geography,
  ProgressEvent,
  StageId,
  World,
  WorldSoFar,
} from "./world/types.js";
export type { River } from "./hydrology/rivers.js";
export { chaikin } from "./lines/smooth.js";
export { placeSpots, waterside } from "./lines/spots.js";
export { coastDetail, watersOf } from "./lines/waters.js";
export type { Polyline, RiverLine, Waters } from "./lines/waters.js";
export { createDetails } from "./plan/details.js";
export { homeBiomes } from "./plan/habits.js";
export { peopleOf } from "./plan/record.js";
export type { Details } from "./plan/details.js";
export { woodsOf } from "./plan/ground.js";
export { farmedIn, streetsIn } from "./plan/plan.js";
export { widthAt } from "./plan/rivers.js";
export type { Plan } from "./plan/plan.js";
export type { CropKind } from "./plan/crops.js";
export { decodeDetails, encodeDetails } from "./save/details.js";
export { joinWorldFile, readWorldFileHead } from "./save/file.js";
export { SaveError, decodeWorld, encodeWorld, piecesOf, withLists } from "./save/record.js";
export type { SaveProblem } from "./save/record.js";
export { createStreams } from "./rng/streams.js";
export { createNoise3D, type Noise3D } from "./noise/noise3.js";
export { meshFromData } from "./geometry/flat-mesh.js";
export {
  away2,
  cellKm,
  isElsewhere,
  kmApart,
  kmBetween,
  middleOf,
  placeOf,
  walkBetween,
} from "./geometry/place.js";
export type { Place } from "./geometry/place.js";
export { NO_SHEET, planAtlas, type Atlas, type SheetPlan } from "./sheet/atlas.js";
export { cutSheet, cutting, type Sheet } from "./sheet/cut.js";
export { offSheet, onSheet, type Frame } from "./sheet/frame.js";
export type { FlatMesh, FlatMeshData, MeshData, RoundMesh } from "./geometry/mesh.js";
export { Biome } from "./biomes/biomes.js";
export { Resource } from "./land/land.js";
export { CONCEPTS } from "./language/concepts.js";
export { foldName } from "./language/names.js";
export type { NameKind } from "./language/names.js";
export { spell } from "./language/orthography.js";
export { RELATION, relationOf } from "./history/diplomacy.js";
export { goodsOf, makersOf } from "./history/economy.js";
export { CRAFTS } from "./history/crafts.js";
export { GOODS, cargoAt, craftOpen, isRare, sourceOpen, type Good } from "./history/goods.js";
export { courseKm, legsIn, roadCourse, roadOpen } from "./history/roads.js";
export { featureCounts, findRanges } from "./history/features.js";
export { captivities, heldFrom, type Held } from "./history/held.js";
export { lordsOf, ownersOf, type TreasureOwner } from "./history/owners.js";
export { blazon } from "./history/heraldry.js";
export type { Arms, Charge, Ordinary, Partition, Tincture } from "./history/heraldry.js";
export { INNOVATIONS } from "./history/innovations.js";
export { checkHistoryInvariants } from "./history/invariants.js";
export { LANDMARK_TITLE } from "./history/landmarks.js";
export { PLACE_EVENTS, placesStruck } from "./history/places.js";
export { seaPorts } from "./history/ports.js";
export { applyEffects, stateAt, statesOf } from "./history/state.js";
export type { YearState } from "./history/state.js";
export { historyStats } from "./history/stats.js";
export { TRADE_INTERVAL } from "./history/trade.js";
export { provinceWealth, type ProvinceWealth } from "./history/wealth.js";
export {
  ASKS,
  GOVERNMENT,
  LANDMARK_STATE,
  SUCCESSION_LAWS,
  TREASURE_KINDS,
} from "./history/types.js";
export { asksAt, quarrelOf } from "./history/asks.js";
export { ASK_WORDS } from "./text/asks.js";
export type {
  DriverCode,
  Effect,
  EventType,
  History,
  HistoryEvent,
  Book,
  BookKind,
  Treasure,
  TreasureKind,
  TreasureStay,
  TreasureWay,
  Landmark,
  LandmarkKind,
  Marriage,
  Reign,
  Settlement,
  Snapshot,
  SubjectKind,
  SuccessionLaw,
} from "./history/types.js";
export { describeCause, describeEvent, describePlain } from "./text/describe.js";
export {
  characterName,
  displayName,
  EVENT_LABELS,
  FORM_NOUNS,
  glossLine,
  governmentAt,
  houseName,
  isYearPart,
  nameIsShared,
  placeQualifier,
  reignsOf,
  settlementNameAt,
  throneTitle,
  worldName,
  yearPart,
} from "./text/entity.js";
export type { EntityKind, EntityRef, SentencePart } from "./text/entity.js";
export { BOOK_WORDS, bookTitle } from "./text/books.js";
export { treasureGloss, treasureName, treasureWord } from "./text/treasures.js";
export { roadName } from "./text/roads.js";
export { LAW_WORDS, subjectText } from "./text/parts.js";
export { tellLegends } from "./text/legends.js";
export type { Told } from "./text/legends.js";
export { cropAt, familyLine, isFarm, placesOn, plotAt } from "./text/plan.js";
export type { PlanPlace } from "./text/plan.js";
export { regnalNumber } from "./text/rulers.js";
export { climateOf, worldLead } from "./text/world.js";
export { LIVES_AS } from "./text/ways.js";
export { WAYS, waysOfLand } from "./peoples/ways.js";
export type { Way } from "./peoples/ways.js";
export { landRecords, recordsAt } from "./records/records.js";
export { WorkedOut, oneByOne } from "./list/worked-out.js";
export { readAhead } from "./text/ahead.js";
export type {
  LandKey,
  LandRecord,
  RecordEntry,
  RecordKey,
  WorldRecord,
} from "./records/records.js";
export {
  BASELINE,
  SUBJECT_SHARES,
  WORLD_SHARES,
  measure as measureStories,
} from "./stories/baseline.js";
export type { Baseline, BaselineRow } from "./stories/baseline.js";
export { DETECTORS } from "./stories/detectors/index.js";
export { findStories } from "./stories/find.js";
export { leadOf, type Lead } from "./stories/lead.js";
export { rarityLine, storyTitle, tellFinding, tellStory } from "./stories/tell.js";
export type { Finding, Stories, Story, StoryFamily } from "./stories/types.js";
