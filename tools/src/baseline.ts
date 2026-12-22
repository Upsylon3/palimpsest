import { fork } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { constants, setPriority, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  DETECTORS,
  GENERATOR_VERSION,
  SUBJECT_SHARES,
  WORLD_SHARES,
  generateWorld,
  measureStories,
  type Baseline,
  type BaselineRow,
  type World,
} from "@palimpsest/core";

const USAGE = `Usage: npm run baseline -- [--worlds 500] [--jobs 5]
Generates standard worlds and writes how rare each kind of story is among them to
packages/core/src/stories/baseline.data.ts. Run it after a change to the generator or to a
detector. 500 worlds take about ten minutes with 6 jobs.`;

const FILE = fileURLToPath(
  new URL("../../packages/core/src/stories/baseline.data.ts", import.meta.url),
);

/** What one world holds: how many subjects of each kind, and what each detector found. */
export interface Sample {
  subjects: Record<string, number>;
  values: Record<string, number[]>;
}

export function sampleOf(world: World): Sample {
  const h = world.society.history;
  return {
    subjects: {
      settlement: h.settlements.length,
      realm: h.realms.length,
      character: new Set(h.reigns.map((r) => r.ruler)).size,
      dynasty: h.dynasties.length,
      people: world.society.peoples.length,
      religion: h.religions.length,
      war: h.wars.length,
      epidemic: h.epidemics.length,
      landmark: h.landmarks.length,
      innovation: h.innovations.length,
    },
    values: measureStories(world),
  };
}

/** A value with four significant digits, never rounded up: what reached it still does. */
function trim(value: number): number {
  if (value === 0) return 0;
  let unit = 1;
  while (value / unit >= 10000) unit *= 10;
  while (value / unit < 1000) unit /= 10;
  return Number((Math.floor(value / unit + 1e-9) * unit).toPrecision(4));
}

/** The table of the samples: for each share of the worlds and of the subjects, the value it reaches. */
export function tabulate(samples: readonly Sample[]): Baseline {
  const rows: Record<string, BaselineRow> = {};
  /** The value that `share` of `total` reach, from the values sorted down; 0 past the last one. */
  const reached = (values: readonly number[], share: number, total: number): number =>
    trim(values[Math.max(1, Math.round(share * total)) - 1] ?? 0);
  for (const d of DETECTORS) {
    const best = samples.map((s) => s.values[d.id]![0] ?? 0).sort((a, b) => b - a);
    const all = samples.flatMap((s) => s.values[d.id]!).sort((a, b) => b - a);
    const total = samples.reduce((n, s) => n + s.subjects[d.kind]!, 0);
    rows[d.id] = {
      worlds: WORLD_SHARES.map((share) => reached(best, share, samples.length)),
      subjects: SUBJECT_SHARES.map((share) => reached(all, share, total)),
    };
  }
  return { generator: GENERATOR_VERSION, worlds: samples.length, rows };
}

/** The table as a source file, one line for each list of numbers. */
export function sourceOf(baseline: Baseline): string {
  const rows = Object.entries(baseline.rows).map(
    ([id, row]) =>
      `    "${id}": {\n      worlds: [${row.worlds.join(", ")}],\n      subjects: [${row.subjects.join(", ")}],\n    },\n`,
  );
  return `import type { Baseline } from "./baseline";

// Written by \`npm run baseline\`. Do not edit it by hand.
export const BASELINE_DATA: Baseline = {
  generator: "${baseline.generator}",
  worlds: ${baseline.worlds},
  rows: {
${rows.join("")}  },
};
`;
}

/** Samples every `jobs`-th world from `first` on, and writes them to `out`. */
function work(first: number, jobs: number, worlds: number, out: string): void {
  const samples: Sample[] = [];
  for (let i = first; i < worlds; i += jobs) {
    samples.push(sampleOf(generateWorld({ seed: `baseline-${i}`, size: "standard" })));
    process.send?.("done");
  }
  writeFileSync(out, JSON.stringify(samples));
}

async function main(): Promise<void> {
  const { values: args } = parseArgs({
    options: {
      worlds: { type: "string", default: "500" },
      jobs: { type: "string", default: "5" },
      part: { type: "string" },
      out: { type: "string" },
      help: { type: "boolean", default: false },
    },
  });
  if (args.help) return console.log(USAGE);
  const [worlds, jobs] = [Number(args.worlds), Number(args.jobs)];
  if (!(worlds >= 1) || !(jobs >= 1)) throw new RangeError(USAGE);
  // The computer stays usable meanwhile.
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  if (args.part !== undefined) return work(Number(args.part), jobs, worlds, args.out!);

  const dir = mkdtempSync(join(tmpdir(), "palimpsest-baseline-"));
  let done = 0;
  const outs = await Promise.all(
    Array.from({ length: jobs }, (_, part) => {
      const out = join(dir, `${part}.json`);
      const child = fork(fileURLToPath(import.meta.url), [
        ...["--part", `${part}`, "--out", out, "--worlds", `${worlds}`, "--jobs", `${jobs}`],
      ]);
      child.on("message", () => {
        if (++done % 50 === 0) console.log(`${done} of ${worlds} worlds`);
      });
      return new Promise<string>((resolve, reject) =>
        child.on("exit", (code) =>
          code === 0 ? resolve(out) : reject(new Error(`job ${part} ended with ${code}`)),
        ),
      );
    }),
  );
  const samples = outs.flatMap((out) => JSON.parse(readFileSync(out, "utf8")) as Sample[]);
  rmSync(dir, { recursive: true });
  writeFileSync(FILE, sourceOf(tabulate(samples)));
  console.log(`wrote ${FILE}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
