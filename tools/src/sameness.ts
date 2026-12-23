import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { generateWorld } from "@palimpsest/core";
import { sampleWorlds } from "./jobs";
import {
  commonest,
  pastLimits,
  portraitOf,
  samenessOf,
  tightened,
  type Portrait,
  type Sameness,
} from "./sameness-measures";

const USAGE = `Usage: npm run sameness [-- --size tiny|standard --worlds N --jobs 5 --tighten]
Measures how alike worlds of one size are, and fails when that is past a limit in
tools/data/sameness-limits.json. Tiny worlds, the default, are checked by the tests too; run it on
standard ones before a release. --tighten brings the limits near what was measured, never away.`;

const FILE = fileURLToPath(new URL("../data/sameness-limits.json", import.meta.url));

/** How many worlds of each size are compared. */
export const WORLDS = { tiny: 24, standard: 100 };
export type Size = keyof typeof WORLDS;

export const readLimits = (): Record<Size, Sameness> =>
  JSON.parse(readFileSync(FILE, "utf8")) as Record<Size, Sameness>;

export const portraitAt = (size: Size, i: number): Portrait =>
  portraitOf(generateWorld({ seed: `sameness-${i}`, size }));

async function main(): Promise<void> {
  const { values: args } = parseArgs({
    options: {
      size: { type: "string", default: "tiny" },
      worlds: { type: "string" },
      jobs: { type: "string", default: "5" },
      tighten: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  if (args.help) return console.log(USAGE);
  const size = args.size as Size;
  const [worlds, jobs] = [Number(args.worlds ?? WORLDS[size]), Number(args.jobs)];
  if (!(worlds >= 2) || !(jobs >= 1)) throw new RangeError(USAGE);
  const portraits = await sampleWorlds(import.meta.url, worlds, jobs, (i) => portraitAt(size, i));
  if (portraits === null) return;

  const limits = readLimits();
  const measured = samenessOf(portraits);
  console.log(`${worlds} ${size} worlds`);
  for (const [what, value] of Object.entries(measured))
    console.log(`  ${what.padEnd(36)}${value.toFixed(3)}  limit ${limits[size][what] ?? "none"}`);
  console.log("The commonest sentences, and their share of a world's:");
  for (const [shape, share] of commonest(portraits))
    console.log(`  ${(100 * share).toFixed(1).padStart(4)} %  ${shape}`);
  if (args.tighten) {
    limits[size] = tightened(limits[size], measured);
    writeFileSync(FILE, JSON.stringify(limits, null, 2) + "\n");
  }
  const past = pastLimits(measured, limits[size]);
  if (past.length === 0) return;
  console.error(`Too alike:\n  ${past.join("\n  ")}`);
  process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
