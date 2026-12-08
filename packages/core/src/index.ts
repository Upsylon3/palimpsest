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
