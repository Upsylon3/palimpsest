import { fork } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import type { World } from "@palimpsest/core";
import { sampleWorlds } from "./jobs";
import { mixTheyShare } from "./sameness-measures";

const USAGE = `Usage: npm run figures [-- --worlds 40 --size standard --jobs 6 --of <folder> --time]
What the histories of many worlds come to: how reigns end, what wars are fought for, how faiths
part, and the mix of events that two worlds share. The worlds are those of the sameness check.
--of reads the generator of another checkout of this repository, for example of an older release.
--time makes the worlds one at a time, each in a process of its own, first with that other
generator and then with this one, and compares how long they took and how much memory at the most.`;

type Counts = Record<string, number>;
type Core = typeof import("@palimpsest/core");

/** What one world comes to. */
interface Figures {
  /** Numbers of its own, by what they count. */
  numbers: Counts;
  /** How often each kind of a thing is in it, by the thing. */
  kinds: Record<string, Counts>;
}

const HERE = fileURLToPath(new URL("../..", import.meta.url));

const coreOf = async (folder: string): Promise<Core> =>
  (await import(pathToFileURL(resolve(folder, "packages/core/src/index.ts")).href)) as Core;

function countOf(list: readonly string[]): Counts {
  const counts: Counts = {};
  for (const what of list) counts[what] = (counts[what] ?? 0) + 1;
  return counts;
}

/** A record of a list, which was an array before 1.6.0. */
const at = <T>(
  list: { get(id: number): T | undefined } | readonly T[],
  id: number,
): T | undefined => ("get" in list ? list.get(id) : list[id]);

/**
 * How each reign that is over ended: as the world says, or, for one of a generator before 1.5.0, as
 * far as the years, the next reign and the events tell.
 */
function endsOf({ history: h }: World["society"]): { out: string; housed: boolean }[] {
  const united = new Set<number>();
  for (const e of h.events) if (e.type === "realm-inherited") united.add(e.realms[1]!);
  const next = new Map<number, (typeof h.reigns)[number]>();
  const ends: { out: string; housed: boolean }[] = [];
  for (const r of [...h.reigns].reverse()) {
    const after = next.get(r.realm);
    next.set(r.realm, r);
    if (r.end < 0) continue;
    const said = (r as { out?: string }).out;
    if (said !== undefined) {
      ends.push({ out: said, housed: r.dynasty >= 0 });
      continue;
    }
    const out =
      after?.how === "usurpation"
        ? "deposed"
        : after === undefined
          ? united.has(r.realm)
            ? "union"
            : "fall"
          : at(h.characters, r.ruler)!.died === r.end
            ? "died"
            : "office";
    ends.push({ out, housed: r.dynasty >= 0 });
  }
  return ends;
}

/** How each ruler taken in war came out of it; none in a generator before 1.5.0. */
function prisonsOf(core: Partial<Core>, { history: h }: World["society"]): string[] {
  return (core.captivities?.(h) ?? []).map((x) => {
    const how = at(h.events, x.freed)?.causes[0];
    if (how === undefined) return x.to < 0 ? "still held" : "died";
    return how.kind === "event" ? at(h.events, how.event)!.type : how.code;
  });
}

/** How many treasures there are, how many held the middle one, and how many were found again. */
function treasuresOf(core: Partial<Core>, h: World["society"]["history"]): Counts {
  const all = (h as Partial<typeof h>).treasures ?? [];
  const owners = all.map((t) => core.ownersOf?.(h, t).length ?? 0);
  return {
    treasures: all.length,
    "owners of the middle treasure": all.length > 0 ? middleOf(owners) : 0,
    "treasures lost and found": all.filter((t) => t.stays.some((s) => s.how === "found")).length,
  };
}

/** The ends that say nothing of a ruler's luck: the realm went with the reign, or a term was over. */
const APART = new Set(["fall", "union", "office", "term"]);

function figuresOf(core: Core, world: World): Figures {
  const h = world.society.history;
  const stats = core.historyStats(world);
  const ends = endsOf(world.society);
  const housed = ends.filter((e) => e.housed && !APART.has(e.out));
  const prisons = prisonsOf(core, world.society);
  return {
    numbers: {
      events: h.events.length,
      "notable events": h.events.filter((e) => e.notable).length,
      "realms ever": stats.realmsEver,
      "realms now": stats.realmsAlive,
      wars: stats.wars,
      "wars per realm and century": stats.warsPerRealmCentury,
      reigns: stats.reigns,
      "median reign": stats.medianReign,
      "begun as a minor, %": (100 * h.reigns.filter((r) => r.regent >= 0).length) / stats.reigns,
      "usurped, %": 100 * stats.usurpationShare,
      "reigns with no natural end, %":
        (100 * housed.filter((e) => e.out !== "died").length) / Math.max(1, housed.length),
      "rulers taken in war": prisons.length,
      faiths: stats.religions,
      "faiths now": stats.religionsNow,
      schisms: stats.schisms,
      landmarks: stats.landmarks,
      ...treasuresOf(core, h),
      "people now, million":
        h.snapshots.at(-1)!.provincePopulation.reduce((sum, n) => sum + n, 0) / 1e6,
    },
    kinds: {
      "ends of reigns": countOf(ends.map((e) => e.out)),
      "ends of reigns of rulers with a house, of realms that lived on": countOf(
        housed.map((e) => e.out),
      ),
      "how captive rulers came out of it": countOf(prisons),
      wars: stats.goalKinds,
      landmarks: stats.landmarksByKind,
      events: countOf(h.events.map((e) => e.type)),
      "notable events": countOf(h.events.filter((e) => e.notable).map((e) => e.type)),
    },
  };
}

const middleOf = (values: readonly number[]): number =>
  [...values].sort((a, b) => a - b)[values.length >> 1]!;

const short = (n: number): string => n.toFixed(Number.isInteger(n) || n >= 1000 ? 0 : 1);

function print(all: readonly Figures[]): void {
  console.log(
    `${"in a world".padEnd(34)}${"least".padStart(9)}${"middle".padStart(9)}${"most".padStart(9)}`,
  );
  for (const what of Object.keys(all[0]!.numbers)) {
    const values = all.map((f) => f.numbers[what]!);
    const row = [Math.min(...values), middleOf(values), Math.max(...values)];
    console.log(what.padEnd(34) + row.map((n) => short(n).padStart(9)).join(""));
  }
  for (const thing of Object.keys(all[0]!.kinds)) {
    const counts = all.map((f) => f.kinds[thing]!);
    const kinds = [...new Set(counts.flatMap((c) => Object.keys(c)))];
    const sum = (kind: string): number => counts.reduce((n, c) => n + (c[kind] ?? 0), 0);
    const total = kinds.reduce((n, kind) => n + sum(kind), 0);
    console.log(`\n${thing}: ${total}`);
    let shared = 0;
    let pairs = 0;
    const some = counts.filter((c) => Object.values(c).some((n) => n > 0));
    some.forEach((a, i) => {
      for (const b of some.slice(i + 1)) {
        shared += mixTheyShare(a, b);
        pairs++;
      }
    });
    console.log(`  two worlds share ${(shared / Math.max(1, pairs)).toFixed(3)} of the mix`);
    for (const kind of kinds.sort((a, b) => sum(b) - sum(a))) {
      const worlds = counts.filter((c) => (c[kind] ?? 0) > 0).length;
      const share = ((100 * sum(kind)) / total).toFixed(1);
      console.log(
        `  ${kind.padEnd(24)}${`${sum(kind)}`.padStart(8)}${share.padStart(7)} %  in ${worlds}`,
      );
    }
  }
}

/** Set in a process that makes one world to be timed: the folder of its generator. */
const TIMED = "PALIMPSEST_TIMED";

interface Taken {
  ms: number;
  mb: number;
}

const inOwnProcess = (folder: string, i: number): Promise<Taken> =>
  new Promise((done, failed) => {
    const env = { ...process.env, [TIMED]: folder, PALIMPSEST_WORLD: `${i}` };
    const child = fork(fileURLToPath(import.meta.url), process.argv.slice(2), { env });
    child.on("message", (taken: Taken) => done(taken));
    child.on("exit", (code) => code !== 0 && failed(new Error(`world ${i} ended with ${code}`)));
  });

async function compareTimes(folder: string, worlds: number): Promise<void> {
  const ratios: Taken[] = [];
  for (let i = 0; i < worlds; i++) {
    // Turn about, so that neither always has the cooler or the busier machine.
    const order = i % 2 === 0 ? [folder, HERE] : [HERE, folder];
    const taken = new Map<string, Taken>();
    for (const from of order) taken.set(from, await inOwnProcess(from, i));
    const [then, now] = [taken.get(folder)!, taken.get(HERE)!];
    ratios.push({ ms: now.ms / then.ms, mb: now.mb / then.mb });
    const said = [then, now].map((t) => `${(t.ms / 1000).toFixed(1)} s ${t.mb.toFixed(0)} MB`);
    console.log(`sameness-${i}: ${said.join(" | ")} | ${(now.ms / then.ms).toFixed(2)}`);
  }
  const mean = (of: (t: Taken) => number): string =>
    (ratios.reduce((sum, r) => sum + of(r), 0) / ratios.length).toFixed(3);
  console.log(`on average ${mean((r) => r.ms)} times as long, ${mean((r) => r.mb)} of the memory`);
}

async function main(): Promise<void> {
  const { values: args } = parseArgs({
    options: {
      worlds: { type: "string", default: "40" },
      size: { type: "string", default: "standard" },
      jobs: { type: "string", default: "6" },
      of: { type: "string", default: HERE },
      time: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  if (args.help) return console.log(USAGE);
  const [worlds, jobs] = [Number(args.worlds), Number(args.jobs)];
  if (!(worlds >= 1) || !(jobs >= 1)) throw new RangeError(USAGE);
  const inputOf = (i: number): { seed: string; size: "standard" } => ({
    seed: `sameness-${i}`,
    size: args.size as "standard",
  });

  const timed = process.env[TIMED];
  if (timed !== undefined) {
    const core = await coreOf(timed);
    const from = performance.now();
    core.generateWorld(inputOf(Number(process.env["PALIMPSEST_WORLD"])));
    const taken = { ms: performance.now() - from, mb: process.resourceUsage().maxRSS / 1024 };
    process.send!(taken);
    process.disconnect?.();
    return;
  }
  if (args.time) return compareTimes(args.of, worlds);

  const core = await coreOf(args.of);
  const all = await sampleWorlds(import.meta.url, worlds, jobs, (i) =>
    figuresOf(core, core.generateWorld(inputOf(i))),
  );
  if (all === null) return;
  console.log(`${worlds} ${args.size} worlds of the generator ${core.GENERATOR_VERSION}\n`);
  print(all);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
