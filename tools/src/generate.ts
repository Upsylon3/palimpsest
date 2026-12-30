import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import {
  Biome,
  Resource,
  STAGES,
  SettingsError,
  asFlat,
  checkGeographyInvariants,
  checkHistoryInvariants,
  createDetails,
  encodeDetails,
  encodeWorld,
  featureCounts,
  findStories,
  generateWorld,
  historyStats,
  joinWorldFile,
  knownWorldArea,
  describeCause,
  describePlain,
  rarityLine,
  storyTitle,
  subjectText,
  tellFinding,
  tellStory,
  worldDigest,
  worldName,
  type World,
  type SentencePart,
  type StageId,
  type WorldSize,
} from "@palimpsest/core";

const USAGE = `Usage: npm run gen -- --seed <seed> [--size tiny|standard|deep|tiny-planet|planet] [--history-years N] [--digest] [--stats] [--time]
  [--chronicle [N]] [--events] [--stories] [--save <file> [--open <numbers>]]
  --history-years N  years of history to simulate (100 to 3000; default by size)
  --digest  print only the world digest
  --stats   print land share, landmasses, water bodies, lakes, rivers, biome shares, the land's
            capacity, the provinces, the peoples (alive at the present and in all), the languages,
            the settlements (ever, alive at the present and by role, and the largest city), the
            event count, the realms (ever, alive at the present, median lifespan), the wars (count,
            per realm per century, battles, median length), the named geographic features
            (landmasses, seas, lakes, rivers, each as named of qualifying) and settled provinces
  --time    print the time of each stage in milliseconds
  --chronicle [N]  print the first N notable events (default 20) as plain sentences, each with
            its causes on an indented line, and the character who decided it and what it is
            about on another
  --events  print every event as a plain sentence with its causes
  --stories  print the stories the world opens with, each with how rare it is, and the rarest
            things that found no place among them
  --save <file>  write the world to a file that the app opens (its name ends in .palimpsest)
  --open <numbers>  put the plans, families and legends of these settlements into that file, as
            if they had been opened in the app (such as 0,7)
Every run checks the geography and history invariants and exits with status 1 if one fails.`;

function fail(message: string): never {
  console.error(`${message}\n\n${USAGE}`);
  process.exit(2);
}

function share(part: number, whole: number): string {
  return `${((100 * part) / whole).toFixed(1)}%`;
}

function printStats(world: World): void {
  const g = world.geography;
  const n = g.mesh.cellCount;
  let land = 0;
  for (let c = 0; c < n; c++) if (g.elevation[c]! >= 0) land += g.mesh.area[c]!;
  const known = knownWorldArea(world);
  console.log(
    `land share: ${(land / known).toFixed(4)} of the known world (wanted ${world.settings.landFraction.toFixed(4)})`,
  );
  console.log(`cells: ${n}, plates: ${g.plates.length}`);

  const count = <T extends string>(kinds: T[]): string => {
    const tally = new Map<T, number>();
    for (const k of kinds) tally.set(k, (tally.get(k) ?? 0) + 1);
    return [...tally].map(([k, v]) => `${k} ${v}`).join(", ") || "none";
  };
  console.log(`landmasses: ${g.landmasses.length} (${count(g.landmasses.map((l) => l.kind))})`);
  console.log(`water bodies: ${g.waterBodies.length} (${count(g.waterBodies.map((w) => w.kind))})`);
  const h = g.hydrology;
  const endorheic = h.lakes.filter((l) => l.endorheic).length;
  console.log(
    `lakes: ${h.lakes.length} (${endorheic} endorheic), rivers: ${h.rivers.length}, dry basins: ${h.dryBasins.length}`,
  );

  const tally = new Float64Array(Object.keys(Biome).length);
  for (let c = 0; c < n; c++) tally[g.biome[c]!] = tally[g.biome[c]!]! + g.mesh.area[c]!;
  let total = 0;
  for (const v of tally) total += v;
  const parts = Object.entries(Biome)
    .map(([name, id]) => ({ name, area: tally[id]! }))
    .filter((b) => b.area > 0)
    .sort((a, b) => b.area - a.area)
    .map((b) => `${b.name} ${share(b.area, total)}`);
  console.log(`biomes (share of the map): ${parts.join(", ")}`);

  let capacity = 0;
  let landArea = 0;
  let landCells = 0;
  let ore = 0;
  for (let c = 0; c < n; c++) {
    capacity += world.land.capacity[c]!;
    if (g.isLand[c] !== 1) continue;
    landArea += g.mesh.area[c]!;
    landCells++;
    if ((world.land.resources[c]! & Resource.Ore) !== 0) ore++;
  }
  console.log(
    `land: capacity ${Math.round(capacity)} people, mean density ${(capacity / landArea).toFixed(1)}/km², ore on ${((100 * ore) / landCells).toFixed(1)} % of land cells`,
  );

  const areas = world.provinces.provinces.map((p) => p.areaKm2).sort((a, b) => a - b);
  const median = areas.length === 0 ? 0 : areas[areas.length >> 1]!;
  console.log(`provinces: ${areas.length} (median area ${Math.round(median)} km²)`);
  const history = historyStats(world);
  console.log(
    `peoples: ${history.peoplesAlive} alive at the present, ${history.peoplesTotal} in all`,
  );
  console.log(`languages: ${world.society.languages.length}`);
  const hist = world.society.history;
  const last = hist.snapshots.at(-1)!;
  const roles = [0, 0, 0];
  for (let i = 0; i < last.settlementAlive.length; i++) {
    if (last.settlementAlive[i] === 1) roles[last.settlementRole[i]!]!++;
  }
  console.log(
    `settlements: ${hist.settlements.length} ever, ${history.settlements} alive at the present (${roles[0]} villages, ${roles[1]} towns, ${roles[2]} cities), largest city ${Math.round(history.largestSettlement)} people`,
  );
  console.log(
    `events: ${hist.events.length} (${hist.events.filter((e) => e.notable).length} notable)`,
  );
  console.log(
    `realms: ${history.realmsEver} ever, ${history.realmsAlive} alive at the present, median lifespan ${history.medianRealmLifespan} years`,
  );
  console.log(
    `wars: ${history.wars} (${history.warsPerRealmCentury.toFixed(2)} per realm per century), ${history.battles} battles, median length ${history.medianWarLength} years`,
  );
  console.log(
    `characters: ${history.characters} ever, ${history.charactersAlive} living at the present; reigns: ${history.reigns}, median ${history.medianReign} years`,
  );
  const laws = Object.entries(history.laws)
    .filter(([, n]) => n > 0)
    .map(([law, n]) => `${law} ${n}`)
    .join(", ");
  console.log(
    `dynasties: ${history.dynasties} (${history.dynastiesExtinct} extinct); usurpations: ${(history.usurpationShare * 100).toFixed(1)} % of reigns; laws: ${laws}`,
  );
  console.log(
    `reigns ended: ${Object.entries(history.reignEnds)
      .sort((a, b) => b[1] - a[1])
      .map(([out, n]) => `${out} ${n}`)
      .join(", ")}`,
  );
  console.log(
    `marriages: ${history.marriages} (${history.royalMarriages} royal); unions of crowns: ${history.unions}; partitions: ${history.partitions}`,
  );
  const modes = history.routesByMode;
  console.log(
    `routes: ${history.routes} ever, ${history.routesOpen} open at the present (land ${modes.land}, river ${modes.river}, sea ${modes.sea}); wealth spread: ${history.wealthSpread.toFixed(1)}x the median per person`,
  );
  const goals = Object.entries(history.goalKinds)
    .map(([k, n]) => `${k} ${n}`)
    .join(", ");
  console.log(
    `diplomacy: ${history.alliances} alliances, ${history.vassalages} vassalages (${history.vassalsNow} vassals at the present), ${history.tributes} tributes, ${history.sales} sales, ${history.peaceMarriages} marriages at a peace; wars with allies: ${history.warsWithAllies}; goals: ${goals}`,
  );
  console.log(
    `religion: ${history.religionsNow} of ${history.religions} religions living (${history.prophetic} by prophets, ${history.schisms} by schism), ${history.provinceConversions} province and ${history.realmConversions} realm conversions`,
  );
  console.log(
    `plague: ${history.greatEpidemics} great and ${history.lesserEpidemics} lesser epidemics, ${history.plagueDeaths} dead in the great ones`,
  );
  console.log(
    `culture: ${history.cultureShifts} shifts, ${history.assimilations} provinces assimilated (${history.peoplesAssimilated} peoples absorbed), ${history.renamedSettlements} settlements renamed`,
  );
  console.log(
    `innovations: ${history.innovations.length} appeared: ${history.innovations.map((i) => `${i.id} ${i.year} (${i.knownBy})`).join(", ")}`,
  );
  console.log(
    `landmarks: ${history.landmarks} begun; at the present ${history.landmarksStanding} standing, ${history.landmarksDamaged} damaged, ${history.landmarksRuined} in ruins (${Object.entries(
      history.landmarksByKind,
    )
      .map(([k, n]) => `${k} ${n}`)
      .join(", ")}); ranges: ${history.rangesNamed} of ${history.ranges} named`,
  );
  const features = featureCounts(world);
  const named = (c: { named: number; qualifying: number }): string =>
    `${c.named} of ${c.qualifying}`;
  console.log(
    `named features: ${features.landmasses.named + features.seas.named + features.lakes.named + features.rivers.named} (landmasses ${named(features.landmasses)}, seas ${named(features.seas)}, lakes ${named(features.lakes)}, rivers ${named(features.rivers)})`,
  );
  console.log(
    `settled: ${history.settledProvinces} of ${history.cradleProvinces} provinces on the continents (${share(history.settledProvinces, Math.max(1, history.cradleProvinces))})`,
  );
}

/** The number of events `--chronicle` prints when it is given without a number. */
const DEFAULT_CHRONICLE = 20;

/** Gives a `--chronicle` without a number its default, so `parseArgs` can read it as `--chronicle=20`. */
function bareChronicle(args: string[]): string[] {
  return args.map((a, i) =>
    a === "--chronicle" && !/^\d+$/.test(args[i + 1] ?? "")
      ? `--chronicle=${DEFAULT_CHRONICLE}`
      : a,
  );
}

/** Prints events as "Year N: sentence", one per line. */
function printEvents(world: World, notableOnly: boolean, limit: number): void {
  let printed = 0;
  for (const e of world.society.history.events) {
    if (printed >= limit) break;
    if (notableOnly && !e.notable) continue;
    console.log(`Year ${e.year}: ${describePlain(world, e)}`);
    // The reasons, as plain text under the event.
    const because = e.causes.map((c) =>
      describeCause(world, c, e.year, e.id)
        .map((p) => (typeof p === "string" ? p : p.text))
        .join(""),
    );
    console.log(`    because ${because.join("; ")}`);
    // Who decided it, and what it is about beyond its places, realms and peoples.
    const who = [
      ...(e.actor >= 0
        ? [`by ${subjectText(world, { kind: "character", id: e.actor }, e.year)}`]
        : []),
      ...(e.subjects.length > 0
        ? [`about ${e.subjects.map((s) => subjectText(world, s, e.year)).join(", ")}`]
        : []),
    ];
    if (who.length > 0) console.log(`    ${who.join("; ")}`);
    printed++;
  }
}

/** The number of findings `--stories` prints after the stories. */
const MORE = 10;

const textOf = (parts: readonly SentencePart[]): string =>
  parts.map((p) => (typeof p === "string" ? p : p.text)).join("");

/** Prints the stories of a world as the guided opening tells them, and the rarest of the rest. */
function printStories(world: World): void {
  const { tour, findings } = findStories(world);
  if (tour.length === 0) console.log("Nothing in this history is rare enough to tell.");
  tour.forEach((story, i) => {
    console.log(`${i + 1}. ${storyTitle(world, story)}`);
    console.log(`   ${tellStory(world, story).map(textOf).join(" ")}`);
    console.log(`   ${rarityLine(story)}`);
  });
  // One of each kind, about others than the stories.
  const told = new Set(tour.map((s) => `${s.subject.kind} ${s.subject.id}`));
  const more: string[] = [];
  for (const f of findings) {
    const subject = `${f.subject.kind} ${f.subject.id}`;
    if (more.length >= MORE || told.has(subject) || told.has(f.detector)) continue;
    told.add(subject).add(f.detector);
    more.push(textOf(tellFinding(world, f)));
  }
  if (more.length > 0) console.log(["also:", ...more].join("\n   "));
}

function main(): void {
  let values;
  try {
    values = parseArgs({
      args: bareChronicle(process.argv.slice(2)),
      options: {
        seed: { type: "string" },
        size: { type: "string", default: "standard" },
        "history-years": { type: "string" },
        digest: { type: "boolean", default: false },
        stats: { type: "boolean", default: false },
        time: { type: "boolean", default: false },
        chronicle: { type: "string" },
        events: { type: "boolean", default: false },
        stories: { type: "boolean", default: false },
        save: { type: "string" },
        open: { type: "string" },
        help: { type: "boolean", default: false },
      },
    }).values;
  } catch (e) {
    fail((e as Error).message);
  }
  if (values.help) {
    console.log(USAGE);
    return;
  }
  const chronicle = values.chronicle === undefined ? undefined : Number(values.chronicle);
  if (chronicle !== undefined && !(Number.isInteger(chronicle) && chronicle >= 0)) {
    fail("--chronicle takes a whole number of events");
  }
  if (values.seed === undefined) fail("missing --seed");
  const historyYears =
    values["history-years"] === undefined ? undefined : Number(values["history-years"]);
  if (historyYears !== undefined && !Number.isInteger(historyYears)) {
    fail("--history-years takes a whole number of years");
  }

  const opened = values.open === undefined ? [] : values.open.split(",").map(Number);
  if (opened.length > 0 && values.save === undefined) fail("--open needs --save");

  const timings: { stage: StageId; ms: number }[] = [];
  let last = performance.now();
  const start = last;
  let world: World;
  try {
    world = generateWorld(
      {
        seed: values.seed,
        size: values.size as WorldSize,
        ...(historyYears === undefined ? {} : { historyYears }),
      },
      (e) => {
        const now = performance.now();
        timings.push({ stage: e.stage, ms: now - last });
        last = now;
      },
    );
  } catch (e) {
    if (e instanceof SettingsError) fail(e.message);
    throw e;
  }
  const total = performance.now() - start;

  const digest = worldDigest(world);
  if (values.digest) {
    console.log(digest);
  } else {
    console.log(`seed ${world.settings.seed}, size ${world.settings.size}`);
    console.log(`generator ${world.generatorVersion}, digest ${digest}`);
  }
  if (values.stats) printStats(world);
  if (chronicle !== undefined) printEvents(world, true, chronicle);
  if (values.events) printEvents(world, false, Infinity);
  if (values.stories) printStories(world);
  if (values.save !== undefined) {
    const pack = (bytes: Uint8Array): Uint8Array => gzipSync(bytes, { level: 9 });
    const details = opened.map((settlement) => ({
      settlement,
      packed: pack(encodeDetails(createDetails(asFlat(world), settlement))),
    }));
    const file = joinWorldFile(worldName(world), pack(encodeWorld(world)), details);
    writeFileSync(values.save, file);
  }
  if (values.time) {
    for (const stage of STAGES) {
      // A stage may report several times (the history reports every 10 years): sum them.
      const ms = timings.filter((x) => x.stage === stage).reduce((a, x) => a + x.ms, 0);
      console.log(`${stage.padEnd(10)} ${ms.toFixed(0).padStart(7)} ms`);
    }
    console.log(`${"total".padEnd(10)} ${total.toFixed(0).padStart(7)} ms`);
  }

  const violations = [...checkGeographyInvariants(world), ...checkHistoryInvariants(world)];
  if (violations.length > 0) {
    for (const v of violations) {
      console.error(`invariant ${v.code}: ${v.message}`);
    }
    process.exit(1);
  }
}

main();
