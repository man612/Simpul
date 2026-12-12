# Local + Codex Cloud development

## Baseline commands (verified from package.json and Containerfile)
Node 24 is used by Containerfile; npm lockfile authoritative. Scripts: npm ci --no-audit --no-fund; npm run build (prebuild generates viewer meshes); npm run dev (predev same, Vite API proxy to localhost:4290); npm start (Fastify serves dist, needs DATABASE_URL); npm run android:sync (build + cap sync android). React 19, Vite 7, Motion 12, Three 0.185.1, Capacitor 8, Fastify 5, Drizzle 0.45, PostgreSQL 17. Check actual package versions on current HEAD; don't upgrade by default.

## Windows owner environment
F:\PROJECTS\Simpul. Use Podman CLI, not Docker Desktop. Start Podman machine if needed; podman build -t localhost/simpul:0.1 . ; powershell -ExecutionPolicy Bypass -File .\Start-Simpul.ps1. App http://127.0.0.1:4290, containers simpul-app and simpul-db, network simpul-net, volume simpul-db-data. Existing script generates local .env password if absent and replaces app container, not DB volume. Never remove volume or reset real data; no public port. Before deployment verify git status/HEAD and backup with recovery procedure if migration. Tag prior image for rollback. Do not commit generated dist, local logs, .env, backup or customer data.

## Portable test commands

Run from the repository root on Node 24. The same npm commands work from Bash and PowerShell.

```sh
npm ci --no-audit --no-fund
npm test
npm run build
npx playwright install chromium
npm run test:ui
```

Use `npx playwright install --with-deps chromium` on Linux CI images that need Chromium's system dependencies. Playwright 1.65.2 and its Chromium revision are pinned through the npm lockfile. To use a compatible system Chromium when the pinned binary is unavailable, set `SIMPUL_CHROMIUM_EXECUTABLE` to its absolute path in the shell and record the browser version. A requested suite fails if the browser cannot launch. Record browser tests as skipped if the environment cannot supply one.

- `npm test` runs Node tests for the catalog, fixtures, three-way merge, refusal of unsafe browser targets, and migration/recovery edge cases. `npm run test:migration` rehearses the [P0-02 workspace contract](decisions/P0-02-workspace-data-contract.md) against the built-in 17-kind synthetic fixture.
- `npm run test:ui` exercises the production build and actual Fastify API with a fresh in-memory fixture for each legacy browser script. It verifies UI save, CCTV form validation, fallback and delivery for 64 assets, project and tools navigation, modal nesting and draft/discard, dark theme, reduced motion, drag and plan pan, wiring palette, batch ports and conflict resolution. The offline reload test blocks the API while serving the app shell, to exercise IndexedDB. PWA offline shell caching is outside that test.
- `npm run test:legacy -- industrial-motion-test.cjs 390` runs a named browser test against a runner-owned fixture. The four active browser regressions (`refined-ui-test.cjs`, `industrial-motion-test.cjs`, `technical-test.cjs`, `palette-test.cjs`) live in `tests/browser-regressions/`; invoke them using the same bare script names through the runner. The child working directory remains the repository root, so source reads and ignored screenshot output are unchanged. The 21 historical diagnostics/asset-render tools are in `tests/manual/`, selected by their original bare names via the explicit registry. They are not automatically certified by the active suite; historical selector/fixture assumptions may need updating. `perf-audit.cjs` is a compatibility wrapper for the isolated performance runner; `seed-demo.mjs` remains a separate operator entry point, never passed to test:legacy. `scripts/archive/align-motion.cjs.txt` is historical source-mutating code, retained for reference, not a normal runnable script. IFC import skips until a repository-owned synthetic `tests/fixtures/example.ifc` exists. Legacy screenshots are ignored in `docs/`. Asset renders go into ignored `test-results/generated-assets/`.
- [.github/workflows/test.yml](../.github/workflows/test.yml) runs install, unit, build and browser checks on Linux and Windows. Linux also runs PostgreSQL with browser save and a one-sample profile to smoke-test the scenarios.

## Isolated PostgreSQL integration

Run either command after the build. Start the Podman machine first on Windows if needed.

```sh
npm run test:db -- --engine=podman --browser
npm run test:db -- --engine=docker --browser
```

The runner generates a unique container name, label and credentials, starts a digest-pinned PostgreSQL 17 image with a temporary filesystem for PGDATA, and binds to an engine-assigned `127.0.0.1` port. The Fastify listener has its own OS-assigned loopback port. The only connection is constructed from the new container's port and generated credentials. The runner expects revision zero and empty data before seeding. It ignores inherited `DATABASE_URL`, the project's `.env`, and existing DB names, networks, containers and volumes. Legacy scripts verify a per-run server token before performing actions. There is no external URL, database or fixture import option.

Browser saves use the real app and PostgreSQL repository. The API checks invalid records, duplicate IDs, concurrent revision rejection, unknown field preservation and readback. A fresh PostgreSQL connection and repeated schema initialization verify persistence. The same check stages and reconstructs the serialized PostgreSQL workspace row in memory. Omit `--browser` for API-only verification with an explicit browser skip. If the engine or isolated database is unavailable, run the unit and in-memory browser suites and record PostgreSQL as skipped. A requested PostgreSQL run fails when provisioning or a test fails.

The run removes only its own container. After an uncatchable interruption, use `podman ps -a --filter name=simpul-test-` or the equivalent Docker command to identify the exact leftover test container for that run before removing that ID. Keep `Start-Simpul.ps1`, the owner's volume `simpul-db-data` and the standalone `seed-demo.mjs --apply` command outside the test procedure.

## Incremental record storage rehearsal

Run `npm run test:sync-db -- --engine=docker` or replace the engine with `podman`. The runner uses a disposable PostgreSQL instance and a dedicated staging API. It seeds synthetic records, injects transaction failures, checks record parity and reconnect from a change cursor, then restores a PostgreSQL dump into a separate database in the same container and verifies another write. The Linux CI matrix runs the same suite. Run `npm run build:record-sync-test` and `npm run test:sync-browser -- --engine=docker` to verify the staged UI, offline PWA shell, durable outbox, lost-response replay and conflict resolution with persistent Chromium. The isolated runner supplies a temporary browser profile and database. After the normal build, run `npm run test:sync-cutover -- --engine=docker` to exercise separate file transfers and thumbnails, queued legacy browser changes, single-writer switching and rollback. These commands create their own test cluster. See [the staged API and storage contract](decisions/P0-03-record-sync-storage.md).

## Test matrix
- Build, static imports, no missing assets (catalog key -> file -> HTTP image, load/failure fallback), unit functions and validation.
- Server API success/errors/revision conflict/idempotency/retry/offline migration; rollback, restart, backup restoration and file checksum.
- Browser 320x568, 390x844, 1280x900 + landscape, keyboard, theme, long labels, scroll, mouse/touch, keyboard focus/escape/back, modal rapid open/close and nested drag, reduced motion; route/3D import and fallback.
- Real end-to-end task journeys in PRODUCT-SPEC. Tests must assert results, not merely screenshot.
- Android actual APK and device validation separate; if unavailable mark SKIPPED. Do not assume npm build is an APK.
- Security/accessibility: actual contrast, target size, focus/drag alternatives, no secrets, auth/access scope for remote, validated imports and privacy.

## Performance method

```sh
npm run test:perf -- --engine=docker --samples=20 --trace
npm run test:perf -- --engine=podman --samples=20
npm run test:perf -- --samples=20
```

With no engine, the profile uses the in-memory repository. Keep the backend fixed for comparisons. The fixture contains 1,170 existing synthetic demo records plus 5,000 deterministic notes. The report records the fixture count, size and hash. Each iteration creates a new Chromium context at 390×844, DPR 1, normal motion, and blocks service workers. It performs a fresh navigation and then reloads the same page with that context's HTTP cache and IndexedDB retained. Browser processes and OS caches may be warm. The fixed interaction sequence asserts that the UI or model actually changed. It covers projects and workspace navigation, editor and nested picker, drag, large list open/search/pagination, plan pan/zoom, scene creation/orbit/zoom/selection, and save through a successful workspace PUT. Each run discards one warmup. Optional `--trace` records the discarded warmup as a Chrome Performance trace, leaving measured iterations free of tracing.

The runner saves raw samples and the summary in ignored `test-results/`. Use the same commit/build procedure, backend, fixture, browser, hardware, viewport, flags and sample count for comparison. Each sample measures the driver round trip to an asserted state and records frame gaps during the action plus a 400 ms settling window. The report includes nearest-rank p50/p95/max, sample counts, the distribution of each action's worst rAF gap, Long Tasks (≥50 ms), Event Timing interaction IDs (max duration per ID, minimum threshold 16 ms), CDP script/layout work, DOM nodes and JS heap snapshots. Scene samples include rebuild count, pins and draw calls/triangles reported by the viewer.

Driver readiness includes Playwright waits, scripted pointer steps and the short-drag hold. rAF intervals reflect frame pacing in this browser. Event Timing is a local diagnostic, separate from field INP. Long Tasks and Event Timing are reported only when supported. JS heap excludes GPU memory. Production build React commit counts, hardware GPU timings, and physical Android/refresh-rate measurements require separate instrumentation or equipment. The profile uses SwiftShader for repeatable software WebGL. If WebGL2 is unavailable, it verifies the app fallback and explicitly skips 3D measurements. See [the recorded baseline](PERFORMANCE-BASELINE.md).

See [Playwright browser management](https://playwright.dev/docs/browsers), [Podman create](https://docs.podman.io/en/latest/markdown/podman-create.1.html), [Chrome DevTools Performance](https://developer.chrome.com/docs/devtools/performance/), [Event Timing](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceEventTiming), [INP](https://web.dev/articles/inp).

## Git / handoff
Before work check latest main and status, choose task ID. Branch/PR from latest main, avoid concurrent edits to migration files, report conflicts. Review diff, test results and user-facing change. Commit, update STATUS and append HANDOFF; merge via authorized workflow, verify remote main SHA. If cloud creates branch/PR only, say main not merged. Owner can use local git fetch origin; git merge --ff-only origin/main on clean tracked main (preserve untracked files); never force pull. Rebuild local Podman for runtime changes after merge; documentation-only changes need no restart.


## Source architecture checks

`npm run test:architecture` is included in `npm test`. The first gate parses JS/JSX/TS/TSX/MJS/CJS using the existing TypeScript dependency and verifies direct literal imports across `src/`, `server/` and `shared/` plus cross-runtime record kinds and limits. It checks import/re-export/literal dynamic import/require, pure-domain boundaries, missing relative source imports and reports local cycle groups. It does not fully resolve computed imports, aliases, package internals or validate all types. `npm run test:domain` covers the extracted calculator/geometry functions and display compatibility. `npm run typecheck:contracts` is a strict JS type check for shared contracts and the calculator/numeric core, included in npm test. TypeScript produces no output files; the full app is not yet type-checked. Keep shared code runtime-neutral. See [software engineering standards](SOFTWARE-ENGINEERING.md). No new npm dependency was added for this gate.

`npm run test:forms` checks 106 baseline form cases and 11 field changes captured from pre-refactor main `08a3f560`, plus direct invariant assertions. The golden fingerprints are compact noncryptographic comparisons; do not regenerate them automatically from the implementation under test. `npm test` also rejects new local literal import cycles. Formatter/linter installation is pending: the lockfile has neither ESLint nor Prettier; generate the real dependency lock with registry access and review transitive changes before adoption.

`npm run test:visual-domain` covers legacy room geometry, screen-space pin occupancy equivalence, per-traversal Three.js disposal deduplication and ordered stylesheet parsing using existing PostCSS. The existing performance scenarios include `pinCollisionChecks` from the scene host; compare actual timing/scene counts on equivalent fixtures rather than treating fewer distance checks as verified FPS improvement. `src/style.css` imports ten contiguous sections in explicit cascade order; retain the bootstrap stylesheet sequence. For later CSS changes capture computed styles and light/dark/mobile/desktop states before consolidating overrides.

`npm run test:scene` covers shared model ownership, prune/final disposal, imported alternative scenes and texture slots, retained resources, cancelled frame callbacks and conservative scene input equality. Browser perf samples also record renderer geometry/texture counts and cached equipment type count, and assert that orbit/zoom/selection do not rebuild geometry. Counts are not GPU memory bytes or physical-device frame rates. For repeat-open/close and custom GLTF testing use synthetic assets only; never attach client drawings to CI.

`npm run test:visual-index` checks old filter/find parity, project scope, one-hop topology and stable derived reference behavior on synthetic inputs (including 6,170 records). The indexed helpers do not copy or persist records. For workspace-state changes also run existing UI interaction and performance scenarios; compare actual render counts/traces before claiming latency reductions.

`npm run test:server-sync` covers the extracted transaction lifecycle, pure write planning, input validation/attachment separation and Fastify injection. Existing isolated PostgreSQL sync/rollback and persistent Chromium tests remain mandatory. Offline shell controller timeout diagnostic prints registration states and cache counts only, rethrows original failure; do not replace the controller gate with a weaker readiness assertion or longer timeout without evidence.

### Syntax preflight and server configuration

Run `npm run check:syntax` before commits; npm test starts with it. `npm run test:server-runtime` tests config and startup/cleanup using synthetic adapters. Direct `npm start` requires explicit `DATABASE_URL=postgresql://.../database` (set securely in your local environment; never commit). Optional SIMPUL_BIND_HOST is 127.0.0.1 (default), ::1 or 0.0.0.0 (explicit container only); SIMPUL_PORT defaults to 4290, 1–65535. Containerfile sets SIMPUL_BIND_HOST=0.0.0.0 so existing Start-Simpul.ps1 host publish `127.0.0.1:4290:4290` remains correct. Do not publish publicly: no auth. Keep port 4290 with existing Vite proxy/Podman script; a custom port needs matching proxy/publish config. Implicit PG* defaults no longer accepted by server entrypoint. TLS options stay in the supplied URI; validated syntax does not guarantee TLS or connectivity. Actual image launch/recovery still requires isolated Podman verification. Never print raw URLs, copy DB backups into images, or change production volumes.

`npm run test:identity` checks the experimental principal mapping contract with synthetic verifiers/mappings; `npm run typecheck:contracts` also checks that module. These tests do not authenticate real tokens. The isolated `test:sync-db` restored synthetic DB now exercises a concurrent write between the reader's authority query and item read. No live DB is used. Full PostgreSQL race verification requires CI or isolated local Docker/Podman.

`npm run test:identity` now includes coarse workspace access policy and read-only PG adapter tests. The existing `npm run test:sync-db -- --engine=docker` (or podman) explicitly installs candidate identity tables in the disposable test DB, checks constraints/access and verifies results after pg_dump/pg_restore. Do not invoke the rehearsal installer on owner DATABASE_URL. These tests do not enable authentication or authorize current HTTP routes. Local full syntax/Node/DB checks require installed dependencies; CI remains the exact-head gate.

`npm run test:scoped-records` runs three contract groups for exact workspace binding, permission checks before queries, transaction choice and absent operator methods. `test:sync-db` includes a scoped-record scenario in its restored disposable database, not local owner DB; it explicitly seeds synthetic empty record generations rather than migrating owner data. Tests exercise overlapping IDs/cursors, replay, file linking, byte hydration, read-only thumbnails, tombstones and competing permission/user updates with a short lock timeout. Run full CI before merge. The rehearsal factory is not registered in production HTTP.

Research-only ENG-10.2/12.1 test plan: see [authenticated/offline session research](decisions/ENG-10-authenticated-offline-session-research.md). No new commands or tests are implemented in this documentation review. Existing test suite still runs local and scoped database rehearsal only; do not claim authenticated HTTP or offline multi-account tests already exist.

`npm run test:authenticated-api` runs four groups for the isolated request-authenticated composition. `test:sync-db` also injects HTTP calls into that composition against the restored synthetic DB; no listener, real auth provider or owner data. `npm run audit:source-size` ranks authored src/server/shared JS/TS/CSS by bytes, physical lines and longest line; explicit generated mesh artifact listed separately. Advisory only; not a formatter, cyclomatic complexity measurement or automatic line cap. Run before targeting a large-module refactor.

Offline shell CI diagnosis: `tests/offline-shell-diagnostics.mjs` captures synthetic static request and worker lifecycle evidence before navigation, and on the original controller timeout compares generated precache file responses with build bytes using Fastify injection. Use `OFFLINE SHELL INSTALL EVIDENCE` to distinguish missing asset, bad response, browser transport/install error or unavailable diagnostic. Do not interpret a passing injection audit as proof of successful offline installation. No timeout change or automatic retry.

ENG-02.1: `npm run lint:correctness` checks missing identifiers in authored JS/JSX plus server/shared JS/MJS; `npm run format:check` checks the explicit initial file scope, `npm run format:write` formats only those files. Both run during npm test. No full-repo prettier --write; preserve generated meshes and mobile upstream. TypeScript files remain under existing syntax/contract checks. ESLint 10 requires supported Node versions (CI Node 24). Expand scope intentionally after review, avoid inline suppressions.

Camera and overlay regression: `node --test tests/scene-camera.test.mjs` exercises the extracted camera with synthetic timing, real Three math, and injected renderer/pin nodes. Full profile still exercises the real browser scene, not replaced by these tests. The no-unused-vars rule is only enforced on three reviewed scene files; formatter scope is explicit in package scripts.

ENG-06.1 repository tests: `node --test tests/repository-boundaries.test.mjs` characterizes SQL call order, scoped authorization/locks, replay, source mismatch, failure rollback and local authority retry. The fixture is a fake PostgreSQL client, not a replacement for disposable PostgreSQL integration, cutover or browser tests.

ENG-12.1: `node --test tests/scoped-draft-revisions.test.mjs` checks draft revision semantics. `testScopedOfflineBrowser` now runs a real IndexedDB transaction fault-injection scenario (aborted draft commit, synthetic quota error after pending write queued). No physical disk filling; actual quota override did not reliably induce an error on local Chromium and is not claimed as verified.

ENG-12.1 local transaction boundary: `node --test tests/workspace-transaction.test.mjs`; scoped browser rehearsal includes `testScopedFeedAtomicity` with malformed second batch, stale page and subsequent local edit preservation. Real IndexedDB, synthetic feed; existing actual PostgreSQL/browser/performance checks remain mandatory.

Incoming record validation: `node --test tests/incoming-records.test.mjs`; browser feed atomicity scenario also tests invalid initial snapshot and immutable existing record position. Full integration remains required; unknown valid payload fields are not stripped.

Attachment transfer checks: `node --test tests/bounded-attachments.test.mjs`; scoped browser suite now includes attachment recovery with corrupt bytes, stalled reader cancellation and valid retry. Shared 25 MiB per-file transfer ceiling matches server upload; not an aggregate memory/storage or file content safety guarantee.

Attachment reuse: `node --test tests/attachment-reuse.test.mjs` measures lookup/checksum counts and exact canonical encoding parity, not RAM or elapsed performance. Keep memoization within one response/operation; always revalidate later responses and preserve noncanonical opaque fields.

P0 wave 1: `node --test tests/p0-foundations.test.mjs`; after build, `npm run test:legacy -- p0-foundations-test.cjs` tests actual draft recovery and calibration against disposable memory fixture; included in test:ui. See P0-CLOSURE.md for remaining release gates.

P0 wave 2: `node --test tests/draft-journal.test.mjs`; production-build p0-foundations-test now restarts a temporary persistent Chromium profile and verifies recovery export. `npm run test:perf -- --samples=5` exploratory baseline in PERFORMANCE-BASELINE. Android CI third mandatory job: JDK21 + SDK36, npm ci, npm run android:sync, android/gradlew :app:assembleDebug, validate ZIP/index/package/target. No release signing or deployment. Local SDK still unresolved; do not claim physical testing from APK build.

Android CI preparation: `bash tests/android-sdk-preparation.sh` (synthetic only), then `bash scripts/prepare-android-sdk.sh` on hosted Linux with SDK present. Reuse platform 36/build-tools 36.0.0 when complete; otherwise locate sdkmanager explicitly and validate installed files. Both SDK environment variables propagated to later steps. No license/SDK install bypass or physical device claim.

P0 wave 3: `node --test tests/legacy-merge-parity.test.mjs`; after build `npm run test:legacy -- legacy-tab-fence-test.cjs`; scoped Chromium suite includes concurrent real IDB legacy write fence, synthetic quota rollback and freeze/resume. All tests use disposable fixtures. Keep old cached legacy tabs closed/reloaded during upgrade; token fencing requires current code on all writers.

P0 wave 4: `node --test tests/sqlite-record-core.test.mjs` uses built-in Node 24 SQLite with disposable files. Scoped browser suite compares eight actual SQLite/IndexedDB states. Android CI builds app + instrumentation APK, verifies SQL asset, runs `scripts/test-android-sqlite-emulator.sh` on disposable hosted runner only. Script refuses local/physical targets. All three jobs required including ANDROID SQLITE EMULATOR REHEARSAL PASS. Native engine remains unmounted.

P0 wave 5: `node --test tests/sqlite-draft-session.test.mjs` (real Node SQLite temp files); Android native CI now requires OK (2 tests) and emulator marker, including actual v1->v2 fixture migration/draft CAS. Current Android app remains on existing storage; no physical proof.

P0 wave 6: `node --test tests/sqlite-file-cache.test.mjs` (real Node SQLite files). Android native gate now requires OK (3 tests) including chunked file recovery/rollback. Current Android app still uses existing storage; cache and row-size limits are rehearsal only.

P0 wave 7: `node --test tests/sqlite-attachment-rows.test.mjs`; four real SQLite tests registered in npm test. Native emulator still requires three tests; new packed JS format has no mounted WebView bridge. Local runner unavailable at review, full CI mandatory.

PR #36 repair: six wave-7 SQLite test groups in sqlite-attachment-rows.test.mjs. Do not bypass Prettier; verify all three jobs. New tests cover validation before I/O and stale publication after file commit.

Wave 8: `node --test tests/sqlite-recovery.test.mjs` uses disposable Node SQLite files only. Never pass owner data to the rehearsal. CI requires all three jobs; formatter diagnostic prints exact diff on failure.

PR #37 CI policy: local `npm test` still runs all quality gates and the complete unit suite. Hosted Linux/Windows expose `npm run test:quality` and `npm run test:unit` as separate required steps so a quality failure does not hide unit failures; a failed gate still blocks build and merge. Formatter diagnostics occur only after those steps, on the disposable checkout. Run `npm run format:write` and `npm test` on an isolated checkout before pushing when available. Do not use `test:unit` alone as acceptance.

Wave 9: disposable Android instrumentation gate now requires `OK (6 tests)` including native gateway scope/lifetime, invalid command and aggregate budget scenarios. No owner or physical device use. Full Linux/Windows/Android CI remains mandatory; no activation.

Wave 10: emulator gate requires `OK (9 tests)`; new staged transfer tests cover actual scoped SQLite roundtrip, rejection, corruption and rollback. Full three-job CI mandatory, no physical device claim.

Wave 11: emulator gate requires `OK (12 tests)`; new session composition and deterministic concurrency/cleanup tests run only in disposable emulator. All three exact-head jobs mandatory; no registered plugin or physical proof.

Offline shell test bootstrap: on first controller timeout only, allow one logged reload when precise ERR_NETWORK_CHANGED registration-script failure, no worker/cache, and successful static manifest audit are observed. Repeat original UI/controller gate before any offline edit. All other failures and any second failure remain fatal. See STATUS; no product resilience or Docker root-cause claim.

Wave 12: explicit two-class disposable emulator suite requires `OK (15 tests)` including NativeSessionWorkerTest. Full three-job CI mandatory; no physical device or active storage proof.

Wave 13: three-class disposable Android suite requires `OK (18 tests)` including NativeSessionOwnerTest. Synthetic grants only, not authentication/physical proof. Full three-job CI mandatory.

Wave 14: four native-grant JS test groups and 21-test explicit Android suite. Fastify injection and synthetic grant transport only; no live provider or TLS proof. Exact-head full CI mandatory.

PR #43 repair: hosted Prettier outputs identical on Windows/Linux; apply exact two hunks. 162/162 JS and 21 native tests verified on previous head; builds/browser still require full exact-head CI.

Wave 15: five-class disposable emulator suite requires `OK (22 tests)` including real Capacitor WebView instrumentation with synthetic temp database. Actual nativePromise calls, not mock PluginCall; no physical or production activation proof. Full three-job CI mandatory.

PR #44 repair: register rehearsal plugin via Capacitor 8.6.3 builder before activity STARTED in separate non-exported debug-source-set Activity. Test normal activity absence and generated proxy roundtrip; retain 22 tests and all CI gates.

PR #44 teardown repair: hosted runner uses bounded targeted adb shutdown, owned-child TERM/KILL escalation, explicit phase logs and failure-preserving EXIT trap. Synthetic cleanup regression runs before emulator boot. Exact-head full CI still mandatory; no product logic changes.

Wave 16: hosted Android rehearsal runs local JVM two-process force-kill staging probe before emulator boot and requires `OK (25 tests)` across six classes, including real 25 MiB chunked staging scenario. No physical process-death or total memory proof. Full exact-head CI required.

Wave 17: `node --test tests/capacitor-sqlite-driver.test.mjs` (seven simulated-transport groups, locally passed); high-level native session regression added to existing SQLite test file. Android instrumentation APK includes actual standalone JS module only as androidTest assets, exercises real generated plugin proxy and reopen/account isolation within existing 25-test suite. Keep all three exact-head jobs mandatory and run pinned Prettier, full npm quality/build/browser tests. No local Android SDK or formatter proof.

PR #46 initial CI: 170/170 JS both OSes, formatting-only quality failure; Android build green, 24/25 native with generic WebView abort. Apply exact formatter hunks, preserve sanitized invalidation cause, add phase/shape diagnostics, close independently identified native worker-to-main delivery admission race with deterministic regression (26 native tests required). 8/8 local isolated JS tests passed; full exact-head CI mandatory. See STATUS/HANDOFF. No activation or P0 acceptance change.

Wave 18: hosted Android rehearsal compiles NativeRecoveryFiles and RecoveryProbe with JDK, requires 29 instrumentation tests including three NativeRecoveryTest scenarios. Local exact pure JDK file probe passed; Android SDK/checkout unavailable locally. Full exact-head CI mandatory; no live backup or restore. See STATUS.

Wave 18 PR #47 exact head `c98d19d7b51894ad2b6efed02f25a18bf511d495`, [CI 48851144251](https://github.com/man612/Simpul/actions/runs/48851144251): 171/171 JS both OSes, 29/29 native and exact JVM recovery probe, all three jobs green. Merged `a4070c0fcaffcd57d12795b450532cf0d965caea`.

Wave 19 P0-05/06 review: independently solve rectangular floor width and height from two measured reference distances using squared normalized deltas, reject nonpositive/contradictory solutions, short segments (<1% normalized length) and near-redundant squared direction equations (relative determinant <0.05). These are conservative engineering rehearsal thresholds, not survey tolerances. Existing one-distance mode retained; MapStudio optional checkbox captures four points and two distances, preview and existing optimistic original-record save. No stored points, walls, unknown fields or cable estimates rewritten. Axis provenance stored as two-distance-axes; scaleState rechecks evidence against dimensions, not certification. Unknown dimensions can use the new mode, still require independent measurements. Shared floor coordinate helper used by plan frame/geometry and 3D scene; centered X/Z mapping and numeric drag delta; preserve image aspect in 3D with centered contained plane, matching SVG meet convention. Reject cross-floor cable estimates in single-floor routeLength and malformed coordinates; 3D badge distinguishes illustrative fallback and unverified dimensions. No registered image transform, rotation, revision mapping, GLB registration, true multi-floor routing, perspective correction or measured mount claim. 2D/3D background image remains unregistered; old stretched 2D comparison retained. Existing user data and server/Android store unchanged.

Research: SVG viewBox and preserveAspectRatio meet (https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/preserveAspectRatio), affine mapping and three independent point pairs (https://docs.opencv.org/4.2.0/d4/d61/tutorial_warp_affine.html). Two distances constrain axis lengths, not translation/rotation/shear; no fake registration. Three additional JS test groups extend P0 foundations for valid landscape/portrait, mixed directions, ambiguous/contradictory evidence, stale metadata, 2D/XZ length equivalence and image aspect, cross-floor guard. Local Node 22.16 smoke-tested the mathematical helper before final sparse-array guard; full exact-head 174 JS and 29 native, pinned formatting/build/browser checks required. Full checkout and Prettier unavailable locally (DNS); no Android/physical survey or rendered browser verification locally. Existing one-distance browser regression retained and extended in the same disposable fixture to select four points, persist independent 30 x 10 m dimensions, and assert all other records unchanged; hosted execution still pending. Next: explicit image/model revision registration and performance/modularization audit. P0-05 not closed.

PR #48 second CI repair (2026-12-12): exact head `cca4740415ebb984b11c37b6f332c365b67399f3`, [run 48913894743](https://github.com/man612/Simpul/actions/runs/48913894743): Linux quality/format and 174/174 JS passed, actual browser regression failed at the new calibration checkbox (`locator.check` timeout; locator resolves, element not visible/stable). Android job passed; Windows still running when repair prepared. The one-distance path and previous draft regression completed before this failure. Source audit found bare checkbox without an established sized design-system control, global Tailwind preflight and mobile input transitions; exact computed-style cause was not captured and is not proven. Replace the bare native input with a full-width existing action/secondary button, accessible stable name and aria-pressed state, native keyboard activation, same reset of points/distances and busy guard. Browser test requires real unforced click, false-to-true pressed state, 0/4 point prompt and visible second distance field before retaining all four point picks, persisted 30 x 10 m and unchanged non-floor records. No timeout, force-click, skip, CSS reset, data migration or geometry algorithm change. Full exact-head Linux/Windows/Android gates required. Local full browser/formatter environment still unavailable. No P0 acceptance upgrade.
