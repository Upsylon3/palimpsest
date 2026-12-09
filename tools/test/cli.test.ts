import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { generateWorld, worldDigest } from "@palimpsest/core";

const script = fileURLToPath(new URL("../src/generate.ts", import.meta.url));
const root = fileURLToPath(new URL("../..", import.meta.url));

function run(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, ["--import", "tsx", script, ...args], {
    cwd: root,
    encoding: "utf8",
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe("gen CLI", () => {
  it("gives the same digest from a separate Node process as in-process", () => {
    const a = run(["--seed", "cli-1", "--size", "tiny", "--digest"]);
    const b = run(["--seed", "cli-1", "--size", "tiny", "--digest"]);
    expect(a.status).toBe(0);
    expect(a.stdout.trim()).toMatch(/^[0-9a-f]{32}$/);
    expect(b.stdout).toBe(a.stdout);
    expect(a.stdout.trim()).toBe(worldDigest(generateWorld({ seed: "cli-1", size: "tiny" })));
  }, 60_000);

  it("prints stats and timings", () => {
    const r = run(["--seed", "cli-1", "--size", "tiny", "--stats", "--time"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("land share");
    expect(r.stdout).toMatch(
      /land: capacity \d+ people, mean density [\d.]+\/km², ore on [\d.]+ % of land cells/,
    );
    expect(r.stdout).toMatch(/provinces: \d+ \(median area \d+ km²\)/);
    expect(r.stdout).toMatch(/^peoples: [1-9]\d* alive at the present, [1-9]\d* in all$/m);
    expect(r.stdout).toMatch(/^settlements: \d+ at the present, largest \d+ people$/m);
    expect(r.stdout).toMatch(
      /^realms: \d+ ever, \d+ alive at the present, median lifespan \d+ years$/m,
    );
    expect(r.stdout).toMatch(
      /^wars: \d+ \([\d.]+ per realm per century\), \d+ battles, median length \d+ years$/m,
    );
    expect(r.stdout).toMatch(
      /^named features: \d+ \(landmasses \d+ of \d+, seas \d+ of \d+, lakes \d+ of \d+, rivers \d+ of \d+\)$/m,
    );
    expect(r.stdout).toMatch(/^settled: \d+ of \d+ provinces on the continents \([\d.]+%\)$/m);
    expect(r.stdout).toContain("hydrology");
  }, 60_000);

  it("rejects a missing seed", () => {
    const r = run(["--size", "tiny"]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("--seed");
  }, 60_000);
});
