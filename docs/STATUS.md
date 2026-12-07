# Current status — update at the end of every implementation session

As of 2026-12-03, three of 27 roadmap packages have verified deliverables on review branches. P0-01 is verified on branch `codex/p0-01-test-baseline` in [PR #1](https://github.com/man612/Simpul/pull/1). Its base is main `1f541a0b4dddf54e99ab0143041d5b72ea8c3b6b`. The historical source audit is based on `5468fd5e9b81fd2654440d418b3e282edccd736c`. P0-02 is verified in [PR #2](https://github.com/man612/Simpul/pull/2), stacked on the P0-01 branch. P0-03 is verified on stacked review branches beginning with [server PR #3](https://github.com/man612/Simpul/pull/3) and [offline client PR #4](https://github.com/man612/Simpul/pull/4), with final verification in [PR #5](https://github.com/man612/Simpul/pull/5). Integration to main is pending.

## Observed working baseline
React/Vite PWA, Capacitor Android scaffold, Fastify/Drizzle/PostgreSQL 17 local via Podman; IndexedDB snapshot and three-way conflict merge. 17 record kinds, 10 systems, 64 local WebP illustrations, 2D plan, 3D viewer, rack, cable routes, wiring, topology, camera coverage estimates, 8 toolbox entries, CSV/JSON, QR labels, conditional forms, project/location context, Langkah/Industrial Soft light/dark. DXF line/polyline, GLB and partial IFC geometry import exist with limitations. Main bootstrap modularized, separate app pages/overlays, record editor/detail/browser, tools, wiring. These are not exhaustive feature certifications.

The pre-P0-01 regression covered viewports 320x568, 390x844, 1280x900, asset fallback, CCTV IP/analog, validation, save to PostgreSQL and QA cleanup, modal/drag/reduced motion. Historical local record count 1,174 (1,170 demo), not a guaranteed present count. No production data in repo. No APK/physical Android validation. Historical screenshots local only.

## Open / verified limitations
- Existing owner deployment still uses the whole-workspace JSONB path pending authorized integration and cutover. Persistent unsaved editor drafts are P0-04. Access remains local-only.
- Location aggregation is not yet canonical site-owned assets; point vs unit identity not separated.
- Fixed SVG 1000x700, stretched background; geometry estimates and GLB fit not surveyed registration. Topology local neighbors on selected floor.
- Tools store result text rather than reproducible structured calculation. Basic test/maintenance records, no full handover PDF or evidence pipeline.
- UI frame stalls: prior 390px headless software rendering p95 pan 16.8 ms, close detail 50.2 ms, editor 117 ms, project 150.5 ms; max project gap 217.4 ms; median editor 16.8 ms. Small/noisy samples; no physical 120 Hz claim.
- No verified native API path to Windows localhost, no native local SQLite yet. No end-to-end real device proof.
- CSS override layers and large context/geometry modules are still candidates for targeted profiling in P0-06.

## P0-01 verification

- Run `npm ci --no-audit --no-fund`, `npm test`, `npm run build`, `npx playwright install chromium`, `npm run test:ui` and `npm run test:db -- --engine=docker --browser` on Linux. Windows uses the same build and browser commands. For a Windows Podman machine, the equivalent DB procedure is `npm run test:db -- --engine=podman --browser`. All listed Linux checks passed locally. GitHub Actions passed the Linux matrix job and Windows install, unit, build and browser steps for the tested implementation. [Development](DEVELOPMENT.md) · [GitHub Actions run](https://github.com/man612/Simpul/actions/runs/47197243853)
- The versioned [performance baseline](PERFORMANCE-BASELINE.md) records the 6,170-record PostgreSQL run at 390×844, including 20 samples per scenario, p50/p95/max and raw artifact paths. Peak rAF gaps were 416.6 ms on warm Beranda reload, 400 ms opening 3D and 366.7 ms saving/syncing. The measurement is Chromium with software WebGL. The historical Windows measurements use a different fixture and procedure.
- The owner DB, volume and configuration were outside the test setup. The implementation has zero data migrations. Real GPU/Android, Podman on the owner's machine, full PWA offline caching and IFC import were skipped.

## P0-02 verification

- [Workspace data contract and migration ADR](decisions/P0-02-workspace-data-contract.md) documents legacy data, target storage, idempotent staging, verification points, and rollback before and after accepting incremental writes.
- `npm test` passed 12 tests. `npm run test:migration` recovered 1,171 synthetic records across 17 kinds, with 3,254 inspected links and 76 file links covering 58 blobs. Four unlinked sites remained distinct and were reported. The tests cover duplicate IDs, invalid and uncertain references, unknown fields, exact encoded file recovery and checksum failures.
- `npm run build` passed with the existing large chunk warning. `npm run test:db -- --engine=docker --browser` passed on disposable PostgreSQL 17.12, including restoration of the serialized workspace after reconnect. The rehearsal operates on JSON only. Deployment, production migration, and full PostgreSQL backup recovery belong to later phases.

## P0-03 server storage verification

- [Staged PostgreSQL contract](decisions/P0-03-record-sync-storage.md) covers record versions, atomic operations, delta reads, tombstones, replay and SHA-256-addressed file bytes. The normal build continues to use the legacy workspace API while cutover is pending.
- `npm run test:sync-db -- --engine=docker` passed on PostgreSQL 17.12 with 1,171 synthetic records. Checks covered interrupted staging and writes, retry, concurrency, conflicts, reconnect, complete cursor replay, file deduplication and backup/restore into a second disposable database. The staged request for one note edit was 379 bytes versus 801,240 bytes for the full fixture array.
- Node tests (12/12), `npm run test:migration`, `npm run build`, `npm run test:db -- --engine=docker --browser` and `npm run test:ui` also passed on Linux. The existing Vite large-chunk warning remains. No production data or container was used for these checks.

## P0-03 offline client verification

- The staged build connects the existing Simpul UI to a durable IndexedDB outbox. An in-flight body survives a lost response and is replayed with the same operation ID. Incoming change batches commit the cursor with their record updates. Disjoint edits are merged and overlapping edits use the existing conflict UI. [Staged client contract and commands](decisions/P0-03-record-sync-storage.md#durable-offline-client)
- `npm test` passed 17 tests. `npm run test:sync-db -- --engine=docker` passed on PostgreSQL 17.12 with request source checks. `npm run build:record-sync-test` and `npm run test:sync-browser -- --engine=docker` passed. The normal UI and legacy browser-to-PostgreSQL regression also passed. Chromium reopened the cached PWA offline in the same profile, replayed a committed request with a lost response, preserved the following edit, rebased a stale-version response, and resolved a same-field conflict. Normal deployment stays on the legacy path.

## P0-03 attachment and cutover verification

- The normal build selects the current server authoring mode. File bytes travel separately from record JSON. A legacy browser's unsent edits are reconciled when incremental sync first opens. The database enforces a single writer, and rollback reverse-exports the committed record versions and originals before granting the legacy writer authority. [Procedure and safeguards](decisions/P0-03-record-sync-storage.md)
- `npm ci --no-audit --no-fund`, `npm test` (20/20), `npm run test:migration`, normal and staging builds, and the isolated `test:sync-db`, `test:sync-browser`, and `test:sync-cutover` commands passed on Linux. Legacy PostgreSQL/browser and UI regressions passed on Linux as well. The cutover rehearsal verified offline migration of legacy edits, separate deduplicated binary upload, 320px thumbnails, exact originals, stale-cutover protection, clean browser rollback and export of an unsent browser edit. No live workspace or production deployment was used.

## Next actionable work

Review the stacked PRs and integrate them in order after approval. Run the staged cutover procedure with the owner's backup/restore gate before switching a live workspace. Begin **P0-04** by persisting unsaved editor drafts and testing recovery after a forced browser restart, while keeping saved changes and sync conflicts visibly distinct.

## Session status template
Date / task ID / base SHA / branch or PR / delivered / migration and rollback / commands + actual results / metrics + environment / skipped tests / open defects / next action / documentation updated.
