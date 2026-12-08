import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/**
 * The worlds whose digests every browser must match to Node's. The tiny one is quick; the
 * standard one is the size users get, and `det-0` has endorheic lakes and dry basins, so the
 * lake resize and sink code is compared across engines as well.
 */
export const DETERMINISM_WORLDS = [
  { seed: "e2e-det", size: "tiny" },
  { seed: "det-0", size: "standard" },
] as const;

export const digestVariable = (seed: string, size: string): string => `E2E_DIGEST_${size}_${seed}`;

export default function globalSetup(): void {
  const root = fileURLToPath(new URL("../../..", import.meta.url));
  for (const { seed, size } of DETERMINISM_WORLDS) {
    const out = execSync(`npm run --silent gen -- --seed ${seed} --size ${size} --digest`, {
      cwd: root,
      encoding: "utf8",
    });
    const digest = out.trim().split(/\s+/).pop() ?? "";
    if (!/^[0-9a-f]{32}$/.test(digest)) throw new Error(`Unexpected digest output: ${out}`);
    // Workers are started after this, so they inherit the variable.
    process.env[digestVariable(seed, size)] = digest;
  }
}
