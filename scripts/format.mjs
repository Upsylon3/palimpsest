#!/usr/bin/env node
// Formats (or, with --check, verifies) the files git tracks or would track.
// The list comes from git, so .gitignore and .git/info/exclude both apply;
// Prettier itself only honours .gitignore and .prettierignore. .prettierignore
// still applies on top of this list.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";

const CHUNK = 200;
const mode = process.argv.includes("--check") ? "--check" : "--write";

const listed = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  },
);
const files = [...new Set(listed.split("\0").filter(Boolean))].filter((file) => existsSync(file));

const prettier = createRequire(import.meta.url).resolve("prettier/bin/prettier.cjs");

let failed = false;
for (let i = 0; i < files.length; i += CHUNK) {
  const result = spawnSync(
    process.execPath,
    [prettier, mode, "--ignore-unknown", "--log-level", "warn", ...files.slice(i, i + CHUNK)],
    { stdio: "inherit" },
  );
  if (result.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
