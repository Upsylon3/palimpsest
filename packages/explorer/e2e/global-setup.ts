import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/**
 * The worlds whose digests every browser must match to Node's. The tiny one is quick; the
 * standard one is the size users get, and `det-0` has endorheic lakes and dry basins, so the
 * lake resize and sink code is compared across engines as well. The digest is `worldDigest`, which
 * covers the whole world with its society and history, so the peoples, the events and the
 * snapshots are compared too: the tiny world runs its default 400 years and the standard one 600.
 */
export const DETERMINISM_WORLDS: readonly {
  seed: string;
  size: string;
  historyYears?: number;
}[] = [
  { seed: "e2e-det", size: "tiny" },
  { seed: "det-0", size: "standard", historyYears: 600 },
];

export const digestVariable = (seed: string, size: string): string => `E2E_DIGEST_${size}_${seed}`;

export default function globalSetup(): void {
  const root = fileURLToPath(new URL("../../..", import.meta.url));
  for (const { seed, size, historyYears } of DETERMINISM_WORLDS) {
    const years = historyYears === undefined ? "" : ` --history-years ${historyYears}`;
    const out = execSync(`npm run --silent gen -- --seed ${seed} --size ${size}${years} --digest`, {
      cwd: root,
      encoding: "utf8",
    });
    const digest = out.trim().split(/\s+/).pop() ?? "";
    if (!/^[0-9a-f]{32}$/.test(digest)) throw new Error(`Unexpected digest output: ${out}`);
    // Workers are started after this, so they inherit the variable.
    process.env[digestVariable(seed, size)] = digest;
  }
}
