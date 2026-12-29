import { computeBiomes } from "../biomes/biomes";
import { cellLatitudes } from "../climate/latitude";
import { computePrecipitation } from "../climate/precipitation";
import { computeTemperature } from "../climate/temperature";
import type { MeshData } from "../geometry/mesh";
import { createFlatMesh, meshFromData, meshToData } from "../geometry/flat-mesh";
import { computeLand } from "../land/land";
import { createCharacterSystem } from "../history/characters";
import { createMarriageSystem } from "../history/marriage";
import { createDemographySystem, createExpansionSystem } from "../history/demography";
import { EventLog } from "../history/log";
import { createSettlementIndex, createSettlementsSystem } from "../history/settlements";
import { createRealmsSystem } from "../history/realms";
import { createColoniesSystem } from "../history/colonies";
import { createHordesSystem } from "../history/hordes";
import { createBooksSystem } from "../history/books";
import { createHavensSystem } from "../history/havens";
import { createLeaguesSystem } from "../history/leagues";
import { createRaidsSystem } from "../history/raids";
import { createSoldiersSystem } from "../history/soldiers";
import { createFeudsSystem } from "../history/feuds";
import { createUnrestSystem } from "../history/unrest";
import { createSourcesSystem } from "../history/sources";
import { createRoadsSystem } from "../history/roads";
import { createTreasuresSystem } from "../history/treasures";
import { createTradeSystem } from "../history/trade";
import { createWarSystem } from "../history/war";
import { createDiplomacySystem } from "../history/diplomacy";
import { createDisastersSystem } from "../history/disasters";
import { createPlagueSystem } from "../history/plague";
import { createReligionSystem } from "../history/religion";
import { createCraftsSystem } from "../history/crafts";
import { createCultureSystem } from "../history/culture";
import { createInnovationSystem } from "../history/innovations";
import { createLandmarkSystem } from "../history/landmarks";
import { createPlacesSystem } from "../history/places";
import { createTemplesSystem } from "../history/temples";
import { createTownsSystem } from "../history/towns";
import { createSplitsSystem } from "../history/splits";
import {
  createSimContext,
  createSimState,
  createSociety,
  simulateHistory,
  type HistorySystem,
} from "../history/simulate";
import type { HistoryEvent, Society } from "../history/types";
import { createNameBook } from "../language/names";
import type { NameBook } from "../language/names";
import { foundPeoples } from "../peoples/peoples";
import { computeProvinces } from "../provinces/provinces";
import { computeHydrology } from "../hydrology/hydrology";
import { createStreams } from "../rng/streams";
import { computeElevation } from "../terrain/elevation";
import { findVolcanoes } from "../terrain/volcanoes";
import { erode } from "../terrain/erosion";
import { knownWorld } from "../terrain/known-world";
import { assignPlates } from "../terrain/plates";
import { describePlain } from "../text/describe";
import { GENERATOR_VERSION } from "../version";
import { findLandmasses, findWaterBodies } from "./regions";
import { SIZE_TABLE, resolveSettings, type WorldSettingsInput } from "./settings";
import {
  STAGES,
  type FlatGeography,
  type FlatWorld,
  type ProgressEvent,
  type StageId,
  type World,
  type WorldSoFar,
} from "./types";

/**
 * The history systems in the order they run each year, built afresh for every run so that no
 * system keeps state between worlds: demography, plague, expansion, settlements, splits, realms,
 * hordes, characters, marriage, unrest, leagues, temples, war, raids, diplomacy, sources, crafts, trade, colonies, religion, culture,
 * innovations, disasters, what strikes places, landmarks, towns.
 */
export function createHistorySystems(): HistorySystem[] {
  const index = createSettlementIndex();
  const places = createPlacesSystem(index);
  return [
    createDemographySystem(),
    createPlagueSystem(),
    createExpansionSystem(index),
    createSettlementsSystem(index),
    createSplitsSystem(),
    createRealmsSystem(),
    createHordesSystem(),
    createCharacterSystem(),
    createMarriageSystem(),
    createUnrestSystem(),
    createLeaguesSystem(),
    createTemplesSystem(),
    createWarSystem({ afterBattle: places.afterBattle }),
    createSoldiersSystem(index),
    createRaidsSystem(index),
    createHavensSystem(),
    createFeudsSystem(index),
    createDiplomacySystem(),
    createSourcesSystem(),
    createCraftsSystem(),
    createTradeSystem(),
    createRoadsSystem(),
    createColoniesSystem(index),
    createReligionSystem(),
    createCultureSystem(),
    createInnovationSystem(),
    createDisastersSystem(index),
    places,
    createLandmarkSystem(index),
    createTownsSystem(index),
    createBooksSystem(),
    createTreasuresSystem(),
  ];
}

/**
 * Generates the geography of a world: mesh, plates, elevation, erosion, climate, hydrology,
 * biomes, regions, land, provinces, peoples and history, in that order. `onProgress` is called once after each stage; the
 * "elevation" and "erosion" events carry the elevation so far as a preview, and the "mesh" event carries the mesh. The same input
 * always gives the same world.
 */
export function generateWorld(
  input: WorldSettingsInput,
  onProgress?: (e: ProgressEvent) => void,
): FlatWorld {
  const s = resolveSettings(input);
  const streams = createStreams(s.seed);
  const made: { soFar?: WorldSoFar } = {};
  const report = (
    stage: StageId,
    extra?: {
      preview?: { elevation: Float32Array };
      mesh?: MeshData;
      year?: number;
      years?: number;
      ticker?: string[];
    },
  ): void => {
    if (onProgress === undefined) return;
    const event: ProgressEvent = {
      stage,
      stageIndex: STAGES.indexOf(stage),
      stageCount: STAGES.length,
    };
    if (extra?.preview !== undefined) event.preview = extra.preview;
    if (extra?.mesh !== undefined) event.mesh = extra.mesh;
    if (extra?.year !== undefined) event.year = extra.year;
    if (extra?.years !== undefined) event.years = extra.years;
    if (extra?.ticker !== undefined) event.ticker = extra.ticker;
    if (made.soFar !== undefined) event.soFar = made.soFar;
    onProgress(event);
  };

  const mesh = createFlatMesh(SIZE_TABLE[s.size], streams("mesh"));
  const meshData = meshToData(mesh);
  report("mesh", { mesh: meshData });

  const { plateOf, plates } = assignPlates(mesh, s, streams("plates"));
  report("plates");

  const raw = computeElevation(mesh, { plateOf, plates }, s, streams("elevation"));
  report("elevation", { preview: { elevation: raw } });

  const elevation = erode(mesh, raw, s);
  report("erosion", { preview: { elevation } });

  const latitude = cellLatitudes(mesh, s);
  const temperature = computeTemperature(mesh, elevation, latitude);
  const precipitation = computePrecipitation(
    mesh,
    elevation,
    latitude,
    temperature,
    streams("climate.precipitation"),
    s.rain,
  );
  report("climate");

  const n = mesh.cellCount;
  const isSea = new Uint8Array(n);
  for (let c = 0; c < n; c++) isSea[c] = elevation[c]! < 0 ? 1 : 0;
  const hydrology = computeHydrology(mesh, elevation, precipitation, temperature, isSea);
  report("hydrology");

  const biome = computeBiomes(mesh, elevation, temperature, precipitation, hydrology, isSea);
  report("biomes");

  const { landmassOf, landmasses } = findLandmasses(mesh, isSea, hydrology.lakeOf);
  const { waterBodyOf, waterBodies } = findWaterBodies(mesh, isSea, hydrology.lakes);
  const isLand = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    isLand[c] = isSea[c] === 0 && hydrology.lakeOf[c]! < 0 ? 1 : 0;
  }

  const geography: FlatGeography = {
    mesh: meshData,
    isLand,
    elevation,
    plateOf,
    plates,
    latitude,
    temperature,
    precipitation,
    hydrology,
    biome,
    landmassOf,
    landmasses,
    waterBodyOf,
    waterBodies,
    volcanoes: findVolcanoes(mesh, { plateOf, plates }, elevation, isLand),
  };
  const soFar: WorldSoFar = { settings: s, geography };
  made.soFar = soFar;
  report("regions");
  const land = computeLand(mesh, geography, streams("land"));
  soFar.land = land;
  report("land");

  const provinces = computeProvinces(mesh, geography, land, s, streams("provinces"));
  soFar.provinces = provinces;
  report("provinces");

  const book: NameBook = createNameBook();
  const inMaking = createSociety({ settings: s, geography, provinces }, book);
  /** The same object; it gets its finished history at the end. */
  const society: Society = inMaking;
  const ctx = createSimContext({
    world: { settings: s, geography, land, provinces },
    society: inMaking,
    book,
    log: new EventLog(),
    state: createSimState(provinces.provinces.length),
    streams,
  });
  foundPeoples(ctx, streams("peoples"));
  soFar.society = society;
  soFar.state = ctx.state;
  report("peoples");

  // While the history runs the log is not yet in `society.history`, so the ticker words its
  // events against a view that has it. Each view is new: `displayName` caches a history's
  // governments, and the cache must not outlive the log that was still growing.
  const log = ctx.log.events;
  const tickerLimit = 3;
  let reported = 0;
  const ticker = (): string[] => {
    const fresh: HistoryEvent[] = [];
    for (let i = log.length - 1; i >= reported && fresh.length < tickerLimit; i--) {
      const e = log.get(i)!;
      if (e.notable) fresh.push(e);
    }
    reported = log.length;
    if (fresh.length === 0) return [];
    const view: World = {
      generatorVersion: GENERATOR_VERSION,
      settings: s,
      geography,
      land,
      provinces,
      society: { ...society, history: { ...society.history, events: log } },
    };
    return fresh.reverse().map((e) => describePlain(view, e, true));
  };
  society.history = simulateHistory(ctx, createHistorySystems(), (year) => {
    if (year % 10 !== 0 || onProgress === undefined) return;
    report("history", { year, years: s.historyYears, ticker: ticker() });
  });
  report("history");

  return {
    generatorVersion: GENERATOR_VERSION,
    settings: s,
    geography,
    land,
    provinces,
    society,
  };
}

/** Area of the known world of `world`, km²: the area `landFraction` is a share of. */
export function knownWorldArea(world: FlatWorld): number {
  return knownWorld(meshFromData(world.geography.mesh), world.settings).area;
}
