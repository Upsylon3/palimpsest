import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  decodeWorld,
  generateWorld,
  readWorldFileHead,
  worldDigest,
  worldName,
} from "@palimpsest/core";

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

  it("simulates the years --history-years asks for and rejects a bad number", () => {
    const r = run(["--seed", "cli-1", "--size", "tiny", "--history-years", "120", "--digest"]);
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe(
      worldDigest(generateWorld({ seed: "cli-1", size: "tiny", historyYears: 120 })),
    );
    expect(run(["--seed", "cli-1", "--history-years", "many"]).status).toBe(2);
    expect(run(["--seed", "cli-1", "--history-years", "50"]).status).toBe(2);
  }, 60_000);

  it("saves the world as a file that gives it back, named after its largest land", () => {
    const folder = mkdtempSync(join(tmpdir(), "palimpsest-"));
    try {
      const path = join(folder, "a world.palimpsest");
      const r = run(["--seed", "cli-1", "--size", "tiny", "--save", path, "--digest"]);
      expect(r.status).toBe(0);
      const file = readFileSync(path);
      const { name, world: part } = readWorldFileHead(file);
      const world = decodeWorld(gunzipSync(file.subarray(part.from, part.to)));
      expect(worldDigest(world)).toBe(r.stdout.trim());
      const lands = [...world.geography.landmasses].sort((a, b) => b.areaKm2 - a.areaKm2);
      const { features, names } = world.society;
      expect(name).toBe(names[features.landmass[lands[0]!.id]!]!.text);
      // A world where no land has a name yet goes by its seed.
      features.landmass.fill(-1);
      expect(worldName(world)).toBe("cli-1");
    } finally {
      rmSync(folder, { recursive: true });
    }
  }, 60_000);

  it("prints stats, stories and timings", () => {
    // A small world has stories to tell once its history is long enough.
    const world = ["--seed", "cli-1", "--size", "tiny", "--history-years", "1500"];
    const r = run([...world, "--stats", "--stories", "--time"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/^1\. \S.*\n {3}\S.*\.\n {3}(About 1 world in|None of) \d+/m);
    expect(r.stdout).toContain("land share");
    expect(r.stdout).toMatch(
      /land: capacity \d+ people, mean density [\d.]+\/km², ore on [\d.]+ % of land cells/,
    );
    expect(r.stdout).toMatch(/provinces: \d+ \(median area \d+ km²\)/);
    expect(r.stdout).toMatch(/^peoples: [1-9]\d* alive at the present, [1-9]\d* in all$/m);
    expect(r.stdout).toMatch(/^languages: [1-9]\d*$/m);
    expect(r.stdout).toMatch(
      /^settlements: \d+ ever, \d+ alive at the present \(\d+ villages, \d+ towns, \d+ cities\), largest city \d+ people$/m,
    );
    expect(r.stdout).toMatch(/^events: \d+ \(\d+ notable\)$/m);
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

  it("prints the first notable events of the history in plain text with --chronicle", () => {
    const r = run(["--seed", "cli-1", "--size", "tiny", "--chronicle", "6"]);
    expect(r.status).toBe(0);
    const lines = r.stdout.split("\n").filter((l) => /^Year \d+: /.test(l));
    expect(lines).toHaveLength(6);
    for (const line of lines) expect(line).toMatch(/^Year \d+: [A-Z].*\.$/);
    expect(lines[0]).toMatch(/^Year 0: /);
    // Each event is followed by its reasons on an indented line.
    expect(r.stdout.split("\n").filter((l) => /^ {4}because /.test(l))).toHaveLength(6);
    // A bare --chronicle prints a default number of events.
    const bare = run(["--seed", "cli-1", "--size", "tiny", "--chronicle"]);
    expect(bare.status).toBe(0);
    expect(bare.stdout.split("\n").filter((l) => /^Year \d+: /.test(l)).length).toBeGreaterThan(6);
  }, 60_000);

  it("prints every event with --events", () => {
    const world = generateWorld({ seed: "cli-1", size: "tiny" });
    const r = run(["--seed", "cli-1", "--size", "tiny", "--events"]);
    expect(r.status).toBe(0);
    const lines = r.stdout.split("\n").filter((l) => /^Year \d+: /.test(l));
    expect(lines).toHaveLength(world.society.history.events.length);
  }, 60_000);

  it("checks the history invariants as well", () => {
    const r = run(["--seed", "cli-1", "--size", "tiny"]);
    expect(r.status).toBe(0);
    expect(r.stderr).toBe("");
  }, 60_000);

  it("prints the usage for --help even beside a bad --chronicle", () => {
    const r = run(["--help", "--chronicle=many"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Usage:");
  }, 60_000);

  it("rejects a missing seed", () => {
    const r = run(["--size", "tiny"]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("--seed");
  }, 60_000);
});
