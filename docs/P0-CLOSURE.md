# P0 closure register — waves 1–7

As of 2026-12-10. Owner resumed P0-04/05 and requested larger coherent delivery waves; P1–P4 product epics remain deferred. This is an evidence/closure view of the original eight P0 packages, not replacement acceptance or a claim of production readiness. Source of truth: ROADMAP, STATUS, decisions, exact commit/CI. Baseline main 4f35be1e, 119/119; current review branch adds actual editor recovery and geometry changes. Every wave must use a disposable synthetic fixture and exact-head CI.

| Package | Integrated evidence / review scope | Remaining release gate / next execution |
|---|---|---|
| P0-01 | Linux/Windows build, browser harness, Linux PostgreSQL; historical multi-sample profile; local review tests/build and new actual UI regression | Repeat equivalent workload with multiple samples (not one-sample smoke); collect p50/p95/max/long tasks, actual memory/interaction and React commits; Windows Podman DB and physical device. Do not treat timing on different fixture/hardware as comparable. |
| P0-02 | 17-kind synthetic migration, byte/hash/unknown-field/ID parity, rollback; scoped identity restore rehearsal | Inventory and explicit review of actual owner workspace locally; approved backup and restore drill, no customer data in git/cloud; domain provenance/relationship decisions and authorized live migration. |
| P0-03 | Staged record DB/browser sync, outbox, source fence, replay, conflict, cutover rollback; attachment checks and page-local reuse | Actual owner cutover only after separate approval, aggregate memory/cache retention, multi-tab legacy risk, quota/eviction/process kill and rollback; prove owner backup. |
| P0-04 | Review: actual local editor journal, status, resume/keep/discard, current-base guard and browser page-reopen offline | Run exact-head CI; full browser process restart, physical Android lifecycle, actual quota/eviction, stale-draft merge/export and retention; real authenticated partition selection before shared-device deployment. |
| P0-05 | Review: shared physical aspect projection, inverse pointer, default non-distorting image display with explicit legacy overlay, uniform known-distance calibration, route corner preservation | Run exact-head CI; independent axes, rotation/image registration and revision mapping, 3D model registration, physical dimensions verified by user, dependent estimate review; no automatic coordinate migration. |
| P0-06 | Module extraction, quality gates, scene resources and index, current editor/geometry boundaries | Profile actual bottlenecks with repeated traces, then fix measured hotspots; further app/legacy state/UI and vendor boundary audit; physical GPU/refresh performance. |
| P0-07 | Capacitor scaffold, PWA build and real cached-shell browser restart | Confirm JDK/Android SDK/Gradle toolchain and build isolated APK; native local SQLite adapter contract, secure authenticated endpoint, actual Android offline/restart/sync and 60/120Hz testing. Never enable cleartext or public local API as workaround. |
| P0-08 | Threat model, scoped authorization/HTTP/identity persistence and browser isolation rehearsal; file limits and validation | Trusted deployment bootstrap, chosen real provider, verified sessions/roles/project/object policy, cross-tab logout/retention, TLS, secure native token storage, actual restore drill and approved exposure. |

## Next coordinated waves

1. Verify wave 1 exact-head Linux/Windows tests, all real DB and browser paths, then owner-approved merge. Review draft lifecycle and geometry behavior at 320/390/1280 in light/dark; correct regressions before starting additional features.
2. P0-01/06 performance evidence + P0-04/05 edge closure: run repeatable profiles of forms, navigation, sync and 3D; measure draft write overhead; implement only measured hot-path fixes. Add true browser process restart and stale draft/export scenarios, reference registration and calibration consistency. No broad visual redesign.
3. P0-03/07/08 secure offline platform: audit native build environment, choose and test local SQLite adapter semantics on synthetic data, authenticated transport/bootstrap and retention policy; provider is an owner choice. Validate real Android and separate test deployment before any actual data/account migration.
4. Owner-controlled local recovery: actual backup and restore with IDs/links/hashes, explicit rollback and recovery targets, owner approves production mode change. Do not mix with feature work or expose runtime without approval.

Exit: all eight original acceptance requirements in ROADMAP plus release scenarios have concrete evidence; a passing PR or percentage of engineering child tasks does not mean P0 is done.

Wave 1 local evidence: 123/123 unit tests, 262 syntax checks, build and full Chromium UI suite passed; Java 25 present, ANDROID_HOME and adb PATH absent. No physical-device or full release acceptance claim.

Wave 1 integrated in PR #30 at `8bf4fba5` after full exact-head CI. Wave 2 review: five repeated exploratory profile samples, 19 scenarios; persistent-browser draft recovery and explicit export; actual draft journal race fix; third mandatory Android debug APK job pending. Full local 127/127 tests, build and targeted UI passed. No full P0 acceptance. Future merge must check all THREE CI jobs (including Android), not only Linux/Windows browser matrix. See STATUS for unresolved limits.

Wave 2 PR #31 initial CI Android failed at sdkmanager lookup (before APK build). Explicit SDK discovery/verification and simulated fallback tests added to same PR; Linux/Windows originally passed. Exact-head all-three-job verification remains open.

Wave 2 integrated PR #31 `ff176cce` after all three CI jobs and postmerge CI passed; debug APK actual build/identity verified, no physical install. Wave 3 review: actual legacy storage write token, stale-tab recovery, transaction fault/rollback checks, structural JSON equality. 129/129 local and targeted browser passed; isolated merge median 94.48 to 10.93 ms (not whole-app performance). Older JS clients do not honor token; close/reload old tabs. Remaining release gates unchanged.

Wave 3 integrated PR #32 `b69dd935` after all three jobs and main CI. Wave 4 review: shared SQLite SQL, unmounted native Java record database and JS core, real SQLite/Chromium IDB parity across eight states, local 134/134, native emulator gate pending. Read [P0-07 decision](decisions/P0-07-native-sqlite-core.md). No native file/draft/bridge, owner migration, physical device or full acceptance claim.

Wave 4 integrated PR #33 `d4c66f98` after all three exact-head CI jobs including actual native emulator test. Wave 5 review: additive v2 isolated draft table, shared revision rules, native lifetime fencing; 140/140 local, nine scoped browser checks, mandatory two native instrumentation tests pending. Native bridge, file cache, secure login/endpoint, owner migration and physical device gates remain open.

Wave 5 integrated PR #34 `4b77c353` after all three exact-head jobs, including 2 Android native tests. Wave 6 review: v3 chunked scoped binary cache, verified reads, atomic repair, 25 MiB exact ceiling tested on Node SQLite, 145/145 local and nine Chromium checks. Three native tests required in CI. Whole-file memory, embedded record/draft size, bridge trust, migration and device proof still open.

Wave 6 integrated PR #35 `51b83057` after all three exact-head jobs including native file cache. Wave 7 review: internal attachment references, file-first publication and missing-file denial. Four new real SQLite tests registered, local runner unavailable; full exact-head CI required. No complete P0 acceptance or native activation.

Wave 7 repair in PR #36: initial Android pass, Linux/Windows formatting failure. Full preflight and concurrent publication tests added; local runner unavailable. All three exact-head jobs required.

Wave 7 second repair: one remaining format failure, no new runtime test evidence. See STATUS/HANDOFF recovery acceptance and CI diagnostic. No native activation or P0 closure.

PR #36 third format check: exact head `87ab89f6`, [CI 48539262628](https://github.com/man612/Simpul/actions/runs/48539262628), Android passed, Linux/Windows stopped at Prettier before unit tests. The failure-only diagnostic ran lockfile-pinned formatter and emitted exactly two hunks in sqlite-attachment-rows.test.mjs. Applied both verbatim with context verification; no test semantics, source, dependencies or gate changes. New exact-head three-job CI required. No backup implementation or owner store changes.

Wave 7 integrated PR #36 `b8cb20e3`, all three jobs passed. Wave 8 review: isolated Node SQLite staging copy and recovery audit, no production backup or activation. All three exact-head jobs required.

Wave 8 PR #37 initial CI failed at formatting only; exact hosted formatter output applied, runtime tests now independently report even when quality fails. All three exact-head jobs remain mandatory.

Wave 8 second CI: quality green, 154/155 on both OSes. Specific case-sensitive assertion repaired; all three exact-head jobs remain mandatory.

Wave 8 PR #37 integrated `b531207f` (155/155; all three jobs passed). Wave 9 in review: fixed scoped native JSON command boundary with bounded metadata snapshots/commits. Trusted session establishment, binary transport, WebView registration, resource budgets, native backup and physical proof remain open.

Wave 9 PR #38 integrated `04e687b9`, all three jobs passed. Wave 10 review: native staged chunk transfer with transactional verified write and verified read-before-exposure. Global quotas, cleanup after process death, bridge composition, native recovery and physical testing remain open.

Wave 10 PR #39 integrated `a833d48f`, all three jobs passed. Wave 11 review: native session composition and stale-response fence; actual trusted identity, WebView delivery, executor, quota, recovery and physical testing remain open.

Wave 11 PR #40 native tests passed, Linux offline bootstrap transport interrupted. Narrow logged single reload on proven initial registration-script network change only; no retry of product operations. Full exact-head CI still required.

Wave 11 PR #40 integrated `fe19b249`, all jobs passed. Wave 12 review: bounded native background scheduling and reserved cleanup; identity/bootstrap, actual WebView delivery, global quotas, native recovery and physical tests remain gates.

Wave 12 PR #41 integrated `c27ef351`, all jobs passed. Wave 13 review: native-only grant seam, internal identity scope and single-owner close fence; no actual authentication or activation, remote revocation, offline policy, quotas, native recovery and physical tests remain open.

Wave 13 PR #42 integrated `72c6edec`, all three jobs passed. Wave 14 review: opt-in authenticated server grant route and native HTTPS resolver; live provider/TLS, actual bridge, offline policy, recovery and physical testing remain gates.

Wave 14 PR #43 initial CI: all JS/native unit tests passed, two format hunks repaired verbatim. Full three-job CI remains mandatory; no activation.

Wave 14 PR #43 integrated `82e0bba1`, all three jobs passed. Wave 15 review: instance-bound Capacitor adapter and actual packaged WebView roundtrip instrumentation; production bridge registration, JS generation fence, trust, resource/recovery and physical gates remain open.

Wave 15 PR #44 initial CI: Android lifecycle registration failed before WebView command. Separate non-exported debug activity registers one-shot instance during bridge creation; normal activity unchanged. Full exact-head CI required.

Wave 15 PR #44 second CI: actual WebView transport and all 22 native tests passed, Android job cancelled after PASS. Bounded teardown repair only; all three exact-head jobs mandatory.

Wave 15 PR #44 integrated `b8ffc307`, all jobs passed. Wave 16 review: one shared native staging slot with cooperative process lock and exact orphan recovery; actual JVM force-kill probe, 25 MiB Android boundary tests. Total resource/backup/JS generation/production trust and physical gates remain open.

PR #45 exact head `093865e40b357dc4ee8831a6684a76e4c4aba1b0`, [CI 48687263835](https://github.com/man612/Simpul/actions/runs/48687263835): all three jobs confirmed successful; merged `7dee7c01cdb8ae763b23929a8b9cd5d4fb204e72`. Checkpoint reports 162 JS and 25 native tests.

Wave 17 (P0-03/04/06/07/08): unmounted standalone Capacitor SQLite JS driver covers snapshot, record CAS, draft CAS, bounded binary upload/download, exact envelopes, 1 MiB/1024-row metadata caps, 64 KiB chunks, 25 MiB file cap and SHA-256 at both ends. One admitted logical driver operation; no retry or queue. Fixed native session ID, required owner AbortSignal, pagehide and explicit close invalidate JS handle; abort rejects pending result even if plugin never settles. 30-second per-command timeout is a conservative rehearsal fail-closed policy, not production SLA or native cancellation. Malformed/unknown replies invalidate, known transfer error attempts one abort; native owner still must revoke/drain/cleanup separately. Existing high-level session also checks driver signal before/after operations and invalidates before JS drain. An already-started commit may persist in its original scope. No new auth, release registration, schema, dependency, owner migration or active-store changes.

### Remaining P0 exit gates (wave 17 audit)

| ID | Required evidence still missing / next dependency |
|---|---|
| P0-01 | Repeat comparable workload with p50/p95/max, long tasks, memory and React commits; owner Windows Podman and physical Android. |
| P0-02 | Local inventory, approved tested owner backup/restore, IDs/links/hashes and provenance review; explicit migration decision. |
| P0-03 | Native backup/restore integrity rehearsal with scope/reference checks, failure injection, aggregate quota/retention, owner cutover and rollback approval. |
| P0-04 | Physical Android lifecycle/process death, quota and retention; stale draft conflict/export and verified account lifecycle. |
| P0-05 | Independent axes/rotation/revision registration and 3D alignment, physical measurement validation; no automatic coordinate migration. |
| P0-06 | Repeated actual profiling, targeted hot-path and responsibility splits, measured device memory/frame pacing. |
| P0-07 | Native driver exact-head CI, trusted composition/secure endpoint, native backup and physical offline/restart/sync; no IndexedDB replacement yet. |
| P0-08 | Real provider, authorized project/object policy, secure token storage/TLS, native navigation/origin and logout/revocation policy, owner restore/exposure approval. |

No package declared closed by this audit. Next dependency: native recovery copy/audit and safe restore rehearsal (synthetic only), then geometry and measured performance; physical and owner-controlled release gates remain mandatory.

PR #46 initial CI: 170/170 JS both OSes, formatting-only quality failure; Android build green, 24/25 native with generic WebView abort. Apply exact formatter hunks, preserve sanitized invalidation cause, add phase/shape diagnostics, close independently identified native worker-to-main delivery admission race with deterministic regression (26 native tests required). 8/8 local isolated JS tests passed; full exact-head CI mandatory. See STATUS/HANDOFF. No activation or P0 acceptance change.

Wave 17 PR #46 exact head `01416bc089444c5816ed9c77bc7530cd2a4c4405` [CI 48843989444](https://github.com/man612/Simpul/actions/runs/48843989444): 171/171 JS on both OSes, 26/26 native incl real WebView driver and worker ordering test, all three jobs passed. Integrated `c0753b162eca721ee3151981ed702c97a56b99b4`.

Wave 18 (P0-02/03/04/06/07/08) review: unmounted native whole-database recovery candidate. Trusted maintenance caller supplies idle, non-default-corruption-handler SQLite connection and private canonical root, exact expected scope set. VACUUM INTO creates new private slot including committed WAL; reject unsupported schema/engine or active transaction; no raw active DB copy or destructive fallback. Audit read-only v3 table allowlist, integrity and foreign-key checks, exact scope set, bounded packed rows and draft metadata, scoped attachment references, ordered chunks, SHA-256 and orphan chunks. Explicit 256 MiB candidate/source preflight, 100,000 audited rows and 64 packed-node depth are rehearsal limits, not total disk/RAM/CPU budgets. Stream file checksum/copy in 64 KiB chunks, fsync file, no overwrite, verify before and after audit, immutable in-memory trusted seal. Restore only to a different newly allocated private file, validate again before returning candidate. No active pointer switch, native owner integration, durable manifest, encryption, external import/export, automatic retention or production migration; directory fsync/power-loss publication and total quota not established. Source must be quiesced by future trusted maintenance owner; no concurrent-writer exclusivity guarantee from this helper. No deletion of source or previous backups; failed slot cleanup targets only known candidate and sidecar names, never scans unrelated files.

Remaining recovery exit: actual owner inventory/backup/restore (P0-02/03), verified JS/native semantic parity and authenticated maintenance lifecycle (P0-04/07/08), measured storage/memory and physical process/power-loss recovery (P0-01/06). No package closure. See STATUS.

Wave 18 PR #47 exact head `c98d19d7b51894ad2b6efed02f25a18bf511d495`, [CI 48851144251](https://github.com/man612/Simpul/actions/runs/48851144251): 171/171 JS both OSes, 29/29 native and exact JVM recovery probe, all three jobs green. Merged `a4070c0fcaffcd57d12795b450532cf0d965caea`.

Wave 19 P0-05/06 review: independently solve rectangular floor width and height from two measured reference distances using squared normalized deltas, reject nonpositive/contradictory solutions, short segments (<1% normalized length) and near-redundant squared direction equations (relative determinant <0.05). These are conservative engineering rehearsal thresholds, not survey tolerances. Existing one-distance mode retained; MapStudio optional checkbox captures four points and two distances, preview and existing optimistic original-record save. No stored points, walls, unknown fields or cable estimates rewritten. Axis provenance stored as two-distance-axes; scaleState rechecks evidence against dimensions, not certification. Unknown dimensions can use the new mode, still require independent measurements. Shared floor coordinate helper used by plan frame/geometry and 3D scene; centered X/Z mapping and numeric drag delta; preserve image aspect in 3D with centered contained plane, matching SVG meet convention. Reject cross-floor cable estimates in single-floor routeLength and malformed coordinates; 3D badge distinguishes illustrative fallback and unverified dimensions. No registered image transform, rotation, revision mapping, GLB registration, true multi-floor routing, perspective correction or measured mount claim. 2D/3D background image remains unregistered; old stretched 2D comparison retained. Existing user data and server/Android store unchanged.

Research: SVG viewBox and preserveAspectRatio meet (https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/preserveAspectRatio), affine mapping and three independent point pairs (https://docs.opencv.org/4.2.0/d4/d61/tutorial_warp_affine.html). Two distances constrain axis lengths, not translation/rotation/shear; no fake registration. Three additional JS test groups extend P0 foundations for valid landscape/portrait, mixed directions, ambiguous/contradictory evidence, stale metadata, 2D/XZ length equivalence and image aspect, cross-floor guard. Local Node 22.16 smoke-tested the mathematical helper before final sparse-array guard; full exact-head 174 JS and 29 native, pinned formatting/build/browser checks required. Full checkout and Prettier unavailable locally (DNS); no Android/physical survey or rendered browser verification locally. Existing one-distance browser regression retained and extended in the same disposable fixture to select four points, persist independent 30 x 10 m dimensions, and assert all other records unchanged; hosted execution still pending. Next: explicit image/model revision registration and performance/modularization audit. P0-05 not closed.

PR #48 initial CI repair (2026-12-12): exact head `9fa64af4abf36e7bbcb3eebc80762288c4cda933`, [run 48913686177](https://github.com/man612/Simpul/actions/runs/48913686177): Linux and Windows both passed 174/174 JS tests, but pinned Prettier reported identical five hunks across four files; build/browser stages blocked. Android still in progress at repair time. Apply all five exact formatter hunks, no logic/test/gate changes. Verify resulting blob hashes against both runners' formatter diff. Full exact-head three-job CI remains mandatory. Repeated formatting failures reflect inability to run the lockfile-pinned formatter before connector-only commits; do not claim manual formatting is verification. Prefer a real checkout with npm ci and npm run format:write, npm run test:quality, npm run test:unit before push (local/Codex environment); retain existing fail-closed CI and diagnostics. No P0 acceptance or user-data changes.
