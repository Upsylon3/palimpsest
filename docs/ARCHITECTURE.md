# Architecture

Palimpsest is an npm workspaces monorepo.

| Workspace           | Purpose                                                                                                                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core`     | The world generator. Pure TypeScript with no DOM access, so it runs in a Web Worker in the browser and in Node for tests and tools. Deterministic: see the rules in [CONTRIBUTING.md](../CONTRIBUTING.md). |
| `packages/explorer` | The web app (Vite, React, TypeScript), deployed to GitHub Pages under `/palimpsest/`.                                                                                                                      |
| `tools`             | Node scripts for generating worlds headlessly (`npm run gen`).                                                                                                                                             |

The design is in [design/2026-12-05-palimpsest-design.md](design/2026-12-05-palimpsest-design.md). The look of the map is defined by [design/atlas-style-reference.html](design/atlas-style-reference.html).

## Tooling

- Strict TypeScript with project references (`npm run typecheck` runs `tsc -b`).
- ESLint with the determinism restrictions for `packages/core/src`; Prettier for formatting.
- Vitest with one project per workspace.
- GitHub Actions: `ci.yml` (lint, typecheck, test, build), `conventions.yml` (commit, branch and PR title rules, release metadata) and `release.yml` (tagged releases, deployment to Pages).
