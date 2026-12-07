# Current status — update at the end of every implementation session

As of 2026-12-07, three of 27 roadmap packages have verified deliverables integrated into main. [PR #5](https://github.com/man612/Simpul/pull/5) integrated the complete review stack (P0-01, P0-02, P0-03) at `daead40ac271c6f1fb36cd4c8d1a38e50ed8090f`. Its repository tree exactly matches tested head `91c836a8253988cd03fcbf6f4c3b62794c9fb39f`, which passed [Linux and Windows CI](https://github.com/man612/Simpul/actions/runs/47231475201). PR #1 was automatically marked merged; #2–#4 were closed as superseded after verifying that their commits are ancestors of main. Source branches remain intact. [Fresh post-merge main CI](https://github.com/man612/Simpul/actions/runs/47785180614) passed Linux and Windows. No live migration, deployment or physical-device testing was performed. The historical audit remains based on `5468fd5e9b81fd2654440d418b3e282edccd736c`.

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

## Integrated maintenance — PR #6

- Owner has paused new product functionality to prioritize maintainability. P0-06 and engineering track are active; P0-04 remains open/deferred.
- Initial browser-regression move failed the safety unit test on both OSes because a root path remained. The shared path registry fix at `df176785` passed `npm test` and `npm run build` on both CI jobs; full follow-up [CI 47786121754](https://github.com/man612/Simpul/actions/runs/47786121754) passed.
- Follow-up code at `09c00568` extracts shared record kind IDs, file-slot rules and the operation batch limit into runtime-neutral `shared/contracts/`; server migration helpers move to `server/migration/`. Browser and server no longer need to import those rules from each other's implementation folders. The new architecture gate is wired into npm test. First combined CI [47787622114](https://github.com/man612/Simpul/actions/runs/47787622114) correctly surfaced a legacy direct node_modules asset path. Refined the gate for exactly the IFC WASM URL import in src/ifc-import.js; added negative assertions for other locations and arbitrary node_modules imports. Final head `a2cf36eb` passed [CI 47788066032](https://github.com/man612/Simpul/actions/runs/47788066032). Merged to main `0ec0021780c1920a05c3dd74892592dd867002d1`; the Git tree matches the tested head. [Post-merge main CI 47796260406](https://github.com/man612/Simpul/actions/runs/47796260406) passed Linux and Windows.
- Roadmap now has two views with a single canonical master and an explicit staged software engineering plan. Historical IDs and acceptance preserved; no product-feature scope or storage schema changes.

## New maintenance review — domain, tooling and quality gates

- Branch `maintenance/p0-06-domain-and-tooling`, base main `0ec00217`. Code commit `9cbb9ba4`: 21 historical browser/manual scripts moved to `tests/manual/`; original names through npm test:legacy and root working directory preserved. Source-edit script archived as text. Registered all 25 active/manual browser scripts explicitly, preserve isolated-server rejection and empty smoke fixture; add tests for paths and rejection for all moved scripts. Root seed-demo.mjs and perf-audit.cjs intentionally retained for operator/compatibility entry points. Manual browser scenarios remain individually unverified.
- Seven calculator formulas now return structured intermediate results in `src/domain/calculations.js`, with existing display and saved-note strings in the feature formatter. Extracted existing route length, coverage and numeric validation into pure geometry module. Existing formulas, units, UI and persistence intentionally unchanged. Characterization tests cover default strings, edge values, route lengths and camera-wall intersection. Known limitations (cable individual-cut allocation and empty IPv4 octet acceptance) are recorded, not corrected as a side effect.
- Architecture gate now rejects UI/infrastructure imports in pure domain, resolves literal relative source imports, and reports strongly connected dependency groups (including lazy edges). Full package/alias/computed-import graph and cycle remediation remain open. Commit `242c0835` adds strict scoped checkJs/noEmit for shared contracts and calculator/numeric modules, using existing TypeScript; EditorConfig establishes new-edit conventions. Full-project types and formatter/lint remain open.
- No dependency, database schema, user data, provider, deployment or new product feature changed. Fresh full CI on the final review head is required; not yet merged or independently run on the owner's Windows Podman/Android.

## Next actionable work

Review the final maintenance head's CI, including type check, unit/domain tests, import diagnostics, builds and existing PostgreSQL/browser suites. Integrate only the verified head. Continue ENG-02.1 scoped formatter/lint, ENG-04.1 form validation separation, ENG-04.2 remaining geometry, ENG-24.2 cycle review, and ENG-05/15 measured runtime refactors. Keep P0-04/P0-05 and feature development deferred, and keep live migration behind the owner backup/restore gate.

## Session status template
Date / task ID / base SHA / branch or PR / delivered / migration and rollback / commands + actual results / metrics + environment / skipped tests / open defects / next action / documentation updated.
