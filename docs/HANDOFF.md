# Session handoff — append newest session entries

## 2026-12-03 — P0-01 portable regression and performance baseline

- Base main `1f541a0b4dddf54e99ab0143041d5b72ea8c3b6b`. Implementation `b6727a67629d33a3d5aeed176e5fbb5aa061795b` and optional trace `e36f260bb8ec3d9f02c1e0bec1d2ff7711d519f5`. Branch `codex/p0-01-test-baseline`, [PR #1](https://github.com/man612/Simpul/pull/1). Integration to main is pending.
- Pin Playwright in `package.json` and `package-lock.json`. The root CJS scripts share the browser config and verify the runner-owned origin. Form, motion, wiring palette and technical sync assertions run from `tests/run.mjs`. `seed-demo.mjs` exports its deterministic synthetic records without writing files or sending requests on import. `tests/` holds synthetic fixtures, merge/catalog/guard unit tests, HTTP API and browser orchestration, PostgreSQL lifecycle, and Chromium profiling.
- `server/index.mjs` still starts Fastify with the PostgreSQL repository. `server/app.mjs` and `server/postgres-workspace.mjs` share the existing routes and revision/storage semantics with the tests. Schema migrations and production data access were unnecessary. The isolated DB uses a run-owned container with temporary PGDATA and a new loopback binding. Rollback is a code revert with no data conversion.
- `npm ci --no-audit --no-fund`, `npm test` (6/6), `npm run build`, `npx playwright install chromium`, `npm run test:ui` (four scripts plus API), and `npm run test:db -- --engine=docker --browser` passed on Codex Cloud Linux. Browser coverage includes 320×568, 390×844 and 1280×900, a PostgreSQL form write and cleanup, IndexedDB reload with the API blocked, conflict resolution, and 64 HTTP WebP responses. Build generated the PWA manifest and service worker and retained the Vite large chunk warning. CI passed the Linux job and Windows install, unit, build and UI steps for the implementation commit. [GitHub Actions run](https://github.com/man612/Simpul/actions/runs/47197243853)
- `npm run test:perf -- --engine=docker --samples=20 --trace` passed all 19 scenarios at 20 samples each with the 6,170-record fixture and software WebGL2. Peak rAF gaps for warm Beranda reload (416.6 ms), opening 3D (400 ms) and save/sync (366.7 ms) remain investigation targets. See [performance baseline](PERFORMANCE-BASELINE.md) for results, raw artifact filenames and interpretation. [Development](DEVELOPMENT.md) records test and profiling procedures.
- Scope limits include historical diagnostics outside the verified suite, IFC without a repository-owned synthetic fixture, full offline PWA loading, Windows Podman DB, hardware GPU and physical Android/APK. Catalog checks verified all 64 original WebP files and their HTTP delivery.
- Exact next action after PR review and authorized integration. Fetch main and verify the integrated SHA, then start **P0-02**. Inventory the 17 existing record kinds, known references, embedded binary fields and unknown metadata in source and synthetic fixtures, then draft the migration/rollback ADR and deterministic validation tests. Keep storage changes behind that ADR.

## 2026-12-03 — continuity pack / approved product direction
Base: 5468fd5e9b81fd2654440d418b3e282edccd736c (latest prior main). Prior runtime and tests documented in UI-REFINEMENT and INDUSTRIAL-MOTION. Added root AGENTS, start/status/product/design/architecture/engineering/research/roadmap/development/project prompts, README entrypoint and documentation allowlist. Documentation-only; no code, data, container, dependency, APK or settings changes. No fresh runtime tests required or claimed. User requested durable complete direction in main for Codex Cloud and future chats. Historical audit baseline preserved; roadmap all open. Next: P0-01 portable test/profiling baseline + P0-02 design migration, before destructive or large storage changes. Physical phone, security and migration verification remain open. Local diagnostics/backups must remain local.

## Template for subsequent entries
- Date / task IDs / agent:
- Base SHA / branch / commits / PR / main merge SHA:
- Goal and scope (including out-of-scope):
- Actual changes + paths:
- Decisions / relevant sources / alternatives:
- Data schema/migration/backups/rollback:
- Test commands, environment, results, failure and skipped:
- Perf metrics / sample count / device:
- Unresolved issues / risk:
- Next exact action + dependencies:
- STATUS/ROADMAP/spec updates:
