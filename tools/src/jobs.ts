import { fork } from "node:child_process";
import { constants, setPriority } from "node:os";
import { fileURLToPath } from "node:url";

/** Set in a process that works out a share of the samples: the first world of its share. */
const SHARE = "PALIMPSEST_FIRST_WORLD";

/**
 * `sample` of each of `worlds` worlds, worked out by `jobs` processes that all run `script`, the
 * caller, with the arguments of this one. null in such a process, which then has nothing left to do.
 */
export async function sampleWorlds<T>(
  script: string,
  worlds: number,
  jobs: number,
  sample: (i: number) => T,
): Promise<T[] | null> {
  // The computer stays usable meanwhile.
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  const share = process.env[SHARE];
  if (share !== undefined) {
    for (let i = Number(share); i < worlds; i += jobs) {
      const message = { i, sample: sample(i) };
      await new Promise((sent) => process.send!(message, sent));
    }
    return null;
  }
  const samples: T[] = [];
  let done = 0;
  const shares = Array.from({ length: Math.min(jobs, worlds) }, (_, first) => {
    let left = Math.ceil((worlds - first) / jobs);
    const env = { ...process.env, [SHARE]: `${first}` };
    const child = fork(fileURLToPath(script), process.argv.slice(2), { env });
    return new Promise<void>((resolve, reject) => {
      child.on("message", (message: { i: number; sample: T }) => {
        samples[message.i] = message.sample;
        if (++done % 50 === 0) console.log(`${done} of ${worlds} worlds`);
        if (--left === 0) resolve();
      });
      child.on("exit", (code) => {
        if (code !== 0) reject(new Error(`job ${first} ended with ${code}`));
      });
    });
  });
  await Promise.all(shares);
  return samples;
}
