# Changelog

All notable changes to Palimpsest are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/). The generator has its own version
(`GENERATOR_VERSION` in `packages/core`), described in CONTRIBUTING.md.

## [Unreleased]

### Fixed

- The conventions check no longer fails on the first push to a branch.

## [0.0.0]

### Added

- Initial setup: npm workspaces (`core`, `explorer`, `tools`), strict TypeScript,
  ESLint with determinism rules for `packages/core`, Prettier, Vitest, and CI.
