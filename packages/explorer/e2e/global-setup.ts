import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** The digest of the determinism world as Node computes it: the browsers must match it. */
export const DETERMINISM_SEED = "e2e-det";
export const DETERMINISM_SIZE = "tiny";

export default function globalSetup(): void {
  const root = fileURLToPath(new URL("../../..", import.meta.url));
  const out = execSync(
    `npm run --silent gen -- --seed ${DETERMINISM_SEED} --size ${DETERMINISM_SIZE} --digest`,
    { cwd: root, encoding: "utf8" },
  );
  const digest = out.trim().split(/\s+/).pop() ?? "";
  if (!/^[0-9a-f]{32}$/.test(digest)) throw new Error(`Unexpected digest output: ${out}`);
  // Workers are started after this, so they inherit the variable.
  process.env.E2E_NODE_DIGEST = digest;
}
