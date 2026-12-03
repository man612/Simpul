# Session handoff — append newest session entries

## 2026-12-03 — P0-03 durable IndexedDB client

- Main verified at `1f541a0b4dddf54e99ab0143041d5b72ea8c3b6b`. `codex/p0-03-offline-outbox` builds on [the staged server PR #3](https://github.com/man612/Simpul/pull/3) at `0b89e22159b4ace22ad291f66c1359ba3607d560`. P0-03 remains in progress.
- Added a per-record confirmed cache, pending edit groups, durable operation IDs and receipts, and atomic cursor application in `src/record-sync/`. The staged build uses Simpul's existing editor and conflict panel. Requests carry the staged source hash. The normal build uses the existing legacy workspace. No live schema, browser migration or production switch was run.
- Reused the three-way merge for rebasing disjoint edits and resolving overlapping edits. The tests cover preservation of opaque JSON fields with prototype-named keys, undo while an earlier operation is in flight, and grouping of related changes. `npm test` passed 17 tests, `npm run build`, `npm run test:ui` and `npm run test:sync-db -- --engine=docker` passed on Linux.
- `npm run build:record-sync-test` and `npm run test:sync-browser -- --engine=docker` passed with a temporary persistent Chromium profile, the cached PWA shell and disposable PostgreSQL. Verified offline restart, exact replay after a lost response, a second saved local edit, stale-version rebase, same-field conflict resolution, and an empty outbox at the server's cursor. See [the staged API/client contract](decisions/P0-03-record-sync-storage.md).
- Next action. Implement separate binary transfer and thumbnails. Follow with legacy IndexedDB reconciliation, a one-writer fence and staged cutover/rollback verification. Physical Android testing and production rollout remain outside this slice.

## 2026-12-03 — P0-03 PostgreSQL server storage slice

- Main remained `1f541a0b4dddf54e99ab0143041d5b72ea8c3b6b`. Branch `codex/p0-03-record-sync-storage` starts on the open P0-02 PR at `97d7650996955a4a110310314a3a703454f31554`. Implementation `c3e59e1e6b605aeb05c69133e0678cab064e7226` is in [PR #3](https://github.com/man612/Simpul/pull/3). The roadmap still has two verified work packages and P0-03 is in progress.
- Added additive PostgreSQL schema, revision-checked staging and record sync repository under `server/`, with a Fastify plugin exercised in isolation. Reused the P0-02 file codec to store supported bytes in a hash-addressed `bytea` table. Cursor and replay receipt commit atomically with record and tombstone updates. Production startup stays on the existing workspace path until client integration and cutover.
- `npm run test:sync-db -- --engine=docker` passed on disposable PostgreSQL 17.12. Tests verified 1,171 seeded records, interrupted transactions, idempotent import and replay, conflicts and cursor pagination, reconnect and full delta replay, deduplicated file bytes, and `pg_dump` plus `pg_restore` into a second disposable database. The one-record edit body measured 379 bytes against 801,240 fixture-array bytes. `npm test` (12/12), `npm run test:migration`, `npm run build`, `npm run test:db -- --engine=docker --browser` and `npm run test:ui` passed on Linux. See [storage contract and commands](decisions/P0-03-record-sync-storage.md).
- Next action. Wire a durable IndexedDB outbox with atomic change application/cursor persistence, merge handling and reconnect verification against the staged server. Then add binary transfer and thumbnail handling and rehearse a fenced switch with reverse-export rollback. Production migration awaits the owner backup and approval gate in P0-02.

## 2026-12-03 — P0-02 workspace data contract and migration rehearsal

- Main verified at `1f541a0b4dddf54e99ab0143041d5b72ea8c3b6b`. Branch `codex/p0-02-data-contract` starts on the open P0-01 review branch at `ea5a3ef82fd5be956fee43ea195ad70dd8086669` to reuse its synthetic fixtures and validation. P0-01 CI passed Linux and Windows. P0-02 implementation is `798bc2ebe0d975739ef8fbf05faa883295535f0a` in [PR #2](https://github.com/man612/Simpul/pull/2). Both changes await integration.
- Added [data contract ADR](decisions/P0-02-workspace-data-contract.md), deterministic in-memory staging and restoration in `scripts/migration/`, and synthetic fixture/edge-case tests in `tests/`. The ADR inventories all legacy kinds and specifies staging, cutover authority, client reconciliation and rollback. Same-name sites retain distinct IDs. Known file slots use shared hashes while their headers and attachment metadata stay attached to each original record.
- `npm test` passed 12 tests on Linux with Node 24.22.3. `npm run test:migration` restored 1,171 records, with 3,254 inspected links, 76 file links and 58 blobs. Four existing synthetic sites lacked an explicit parent. `npm run build` passed with the existing Vite large-chunk warning. `npm run test:db -- --engine=docker --browser` passed on disposable PostgreSQL 17.12 and verified exact recovery of its serialized workspace row.
- No application runtime or schema migration was needed. The rehearsal holds test data in memory. SQL cutover, PostgreSQL backup recovery, and production data inspection are deferred to the corresponding roadmap packages.
- Next action after review and integration. Start **P0-03** on latest main by adding and testing the record table and change log on isolated PostgreSQL. Establish parity with the legacy workspace row, prove interruption and retry behavior, then implement incremental APIs and the local outbox.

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
