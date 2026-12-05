# Changelog

All notable changes to Palimpsest are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/). The generator has its own version
(`GENERATOR_VERSION` in `packages/core`), described in CONTRIBUTING.md.

## [Unreleased]

### Added

- Deterministic math functions (`sin`, `cos`, `atan2`, `exp`, `log`, `pow`) so the same
  seed gives the same world in every browser.
- Named random streams and a stable hasher for world digests.
- Seeded gradient noise with fractal and ridged sums.
- The cell mesh: clipped Voronoi cells over a jittered hex lattice.

### Fixed

- The conventions check no longer fails on the first push to a branch.

## [0.0.0]

### Added

- Initial setup: npm workspaces (`core`, `explorer`, `tools`), strict TypeScript,
  ESLint with determinism rules for `packages/core`, Prettier, Vitest, and CI.
