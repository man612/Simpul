# Master delivery roadmap — shared execution register

## Two development tracks

- [Product development](roadmaps/PRODUCT.md): technician outcomes, workflows, interaction and field engineering. Feature work is deferred during the current software maintenance phase.
- [Software engineering](roadmaps/SOFTWARE-ENGINEERING.md): repository, code quality, portability, security, correctness, tests, operations and long-term maintenance. Current priority.
- [Software engineering standards](SOFTWARE-ENGINEERING.md) and [evidence audit](SOFTWARE-AUDIT.md): technical rules, staged refactor plan and research.

The two track documents are planning views and epic IDs, not duplicate execution registers. This master retains all 27 original P0–P4 work package IDs, dependencies and acceptance requirements. Keep canonical implementation status/evidence here and in STATUS. New engineering-specific work uses stable ENG child IDs defined in the engineering track. Never mark an epic complete just because one child passed. No new features during the maintenance phase unless owner explicitly changes the priority.

Status vocabulary: OPEN / IN PROGRESS / BLOCKED / VERIFIED (with actual tests/commit). Items without an explicit status are OPEN. Keep IDs stable, update status and evidence per session. Work in coherent end-to-end slices, not feature placeholders; plan full product but don't attempt a risky big-bang rewrite. P0 first unless owner explicitly prioritizes a task; note dependencies. Every item includes light/dark mobile/desktop states, accessibility, data migration/recovery where relevant, and regression checks per AGENTS.

Three of 27 packages have verified deliverables integrated via PR #5 at `daead40a`. [Post-merge main CI](https://github.com/man612/Simpul/actions/runs/47785180614) passed. Verification has scope limits: it is not proof of every acceptance requirement, a live cutover, or physical device results. The complete original acceptance text for P0-01–03 is retained below rather than replaced by summaries.

| Package | Evidence and remaining gates |
|---|---|
| P0-01 | VERIFIED DELIVERABLES: [PR #1](https://github.com/man612/Simpul/pull/1), Linux/Windows build/UI and Linux PostgreSQL; [measured baseline](PERFORMANCE-BASELINE.md). Field INP, React commit instrumentation, Windows Podman DB and physical GPU/Android measurements remain unverified. |
| P0-02 | VERIFIED DELIVERABLES: [PR #2](https://github.com/man612/Simpul/pull/2), [migration ADR](decisions/P0-02-workspace-data-contract.md), synthetic round-trip. Live migration approval and local backup/restore still required. |
| P0-03 | VERIFIED DELIVERABLES: [PR #5](https://github.com/man612/Simpul/pull/5), [sync and cutover](decisions/P0-03-record-sync-storage.md), isolated server/client/attachment/restart/rollback tests. No actual owner-data cutover. |
| P0-06 | IN PROGRESS: PRs #6–#16 integrated; main `c47a7a53`. Review `maintenance/p0-08-authenticated-api-context` splits context screens and adds source-size reporting. Formatter/lint, other large modules, performance and architecture acceptance remain open. |
| P0-08 | IN PROGRESS: scoped identity/membership/record repository verified in CI (PR #15–16). Review `maintenance/p0-08-authenticated-api-context` adds isolated authenticated HTTP rehearsal, with [offline session research](decisions/ENG-10-authenticated-offline-session-research.md). Real provider/session, offline isolation, object policy, TLS, recovery and remote deployment gates open. |

See [current status](STATUS.md) for current limitations.

## P0 — reliability, performance, correct geometry, Android
| ID | Scope / dependency | Acceptance |
|---|---|---|
| P0-01 | Portable test harness + baseline profiling | npm ci/build on clean Linux and Windows; isolated synthetic DB; portable Playwright/browser paths, fail real errors; repeat cold/warm navigation, form, drag, sync, 2D/3D traces with fixture sizes; record baseline p50/p95/max, INP separately, long tasks, memory, render count; no production mutation. |
| P0-02 | Data contract and migration ADR; before P0-03/P1-03 | inventory all 17 record kinds, relationships and binary fields; domain schema/provenance, deterministic migration/rollback, ID/unknown field preservation, no name merging, fixtures and validation; owner approval for live migration. |
| P0-03 | Incremental server/local storage and sync (P0-02) | per-record read/write/version, atomic operations, durable outbox/delta cursor, replay/tombstones/conflicts, separate binary store/thumbnail, tested backups and restore; one record change does not upload full dataset; interrupted migration and reconnect tests. |
| P0-04 | Durable drafts and explicit sync state (coordinate P0-03) | reopen draft after forced close/offline; saved locally vs synced vs conflict clearly visible; preserve inactive spec values, recover quota/network errors; no silent data loss. |
| P0-05 | Correct scale and shared coordinate math | 30x10 / 10x30 floor physical ratio, background not distorted, known-distance calibration, legacy point preservation, route lengths test; uncalibrated data clearly flagged. |
| P0-06 | Performance and architecture cleanup (P0-01 baseline) | profile actual bottlenecks; incremental 3D, label spatial index, virtual lists, memo/worker only justified, CSS and modules split by domain; repeat same traces, compare metrics incl tail stalls, no regression in motion/drag/asset fallback. |
| P0-07 | Android offline-capable deployment (P0-03/08) | configurable secure endpoint + local SQLite adapter, APK build, offline restart/sync tested; physical 60/120Hz test with device details, not software-render claim. |
| P0-08 | Security/recovery baseline (before any remote access) | threat model, secure auth/authorization if remote, TLS, schema/file validation, no secrets or data leaks, restore drill on isolated DB, no public localhost service. |

## P1 — context and work
| ID | Scope | Acceptance |
|---|---|---|
| P1-01 | Navigation/home activity | preserve global five destinations; resume actual project/floor/view, back/scroll/filter state, due/blocked/faults, global quick capture; no fabricated data; desktop/touch tested. |
| P1-02 | Flexible work stages + progress | survey/planning/prep/install/test/handover/maintenance optional; distinct counts for surveyed, cable, installed, verified, docs; zero/NA/unknown correct; service-only flow. |
| P1-03 | Location-owned points/asset unit history (P0-02/03) | shared physical assets across projects, replacement retains serial/history, location with multiple projects/floors; no duplicate record or wrong automatic merge. |
| P1-04 | Quick capture/guided/advanced input | prefill context, add 20 devices without repeating specs, sequential codes, bulk edit, Save & add next, draft, field validation, undo, no forced wizard. |
| P1-05 | Design system consolidation | reuse Langkah components, semantic tokens, Industrial Soft, 64 assets; consistent fields, icons, hit targets, modal focus/keyboard/drag, responsive dark/light, visual audit all major states. |

## P2 — engineering workspace
| ID | Scope | Acceptance |
|---|---|---|
| P2-01 | Plan workspace (P0-05) | full-screen mode toolbar, calibrated import and revision, snap/measure, undo/redo, selection, touch/mouse, layered plan and link to tasks/photos; scale confidence. |
| P2-02 | Physical 3D (P0-05/06) | measured/vendor/estimated distinction, real mount anchors, warnings for unsupported locations, registered GLB, cross-view coordinate agreement, no fake geometry as measured, incremental render and resource cleanup. |
| P2-03 | Connectivity/rack (P1-03) | terminal-based graph, passive patch trace across floors, port compatibility/occupancy, logical VLAN/subnet separate, rack U/side/depth rules, wiring provenance, cycles/unknown gaps. |
| P2-04 | Device type catalog | generic + sourced models, dimensions/mount/ports/manual/license, instantiate reviewed port templates, preserve existing 64 art assets, no invented vendor specs. |
| P2-05 | Structured calculators | pure tested formulas, cable cut allocation 7x80m => 3x305m, vertical routes/slack, CCTV groups, PoE port+budget, UPS/voltage drop/Ohm/subnet edge cases, structured inputs/outputs and apply to RAB, limitations clear. |

## P3 — evidence and lifecycle
| ID | Scope | Acceptance |
|---|---|---|
| P3-01 | Inspections/tests | method/instrument/units/limits/source/result, measured evidence and retest history, fail -> corrective work, distinction wire map vs certification; no unsupported safety claim. |
| P3-02 | Maintenance and QR | stable QR resolves offline, work orders, warranty/recurring service, symptoms/cause/action/retest, replacement history and schedule. |
| P3-03 | Handover reporting | PDF report + data export, as-built revision, assets/serials, port/cable/rack, tests/evidence, material/cost, warranty/exceptions/signoff; source revision and export privacy. |
| P3-04 | Photo evidence and documents (P0-03) | originals + thumbnails + non-destructive annotations, before/after, timestamps/object refs, queued upload and offline recovery, access limits. |

## P4 — expansion after foundations
P4-01 richer PDF/DXF/IFC reference support and interoperable export; P4-02 verified vendor catalogs and instrument import; P4-03 collaboration with permissions/audit and secure sync; P4-04 technician usability study and iterative refinement; P4-05 optional automation from real workflow needs. Acceptance defined in ADR/task before implementation. No AI/photorealism-first feature bloat.

## Release acceptance scenarios (all pending full integrated verification)
- New site and project without ambiguity; multiple projects at same site; replace a unit without losing history.
- Add 20 CCTV points efficiently; calibrated plan, cross-floor cable/patch trace, actual vs estimate and BOM.
- Test device, fail/correct/retest; maintenance history and full handover report.
- Offline capture, app restart, reconnect/conflict, interrupted file upload and backup restore with no lost data.
- Touch/mouse/wheel/keyboard, safe area/soft keyboard, 320/390/1280, dark/light, rapid modal reversals, reduced motion.
- Physical Android 60/120Hz tests, frame pacing and performance metrics. No blanket 120FPS claim.
- Secure deployment, no raw secrets/customer data in git; verified migration with counts, IDs, links, attachments and rollback.

## Engineering maintenance checkpoint — 2026-12-10

PR #17 merged at `ed4b5818`, exact PR CI green. ENG-10.2 rehearsal verified, production auth still open. ENG-12.1 first isolated browser slice and ENG-05.1 building-cover extraction in review, not accepted until exact-head CI; see [engineering track](roadmaps/SOFTWARE-ENGINEERING.md) and [handoff](HANDOFF.md). P0 acceptance unchanged.

PR #18 integrated at `15d7272a`; scoped browser rehearsal passed exact-head CI, production authentication still open. ENG-12.1 tab coordination/restart and ENG-05.1 category extraction in review; full acceptance remains open.

PR #19 initial CI failed at the geometry characterization test due to raw numeric hashing. Corrected comparison in review; full exact-head CI still required. No runtime change in the correction.

PR #19 integrated at `08a98f47` with 88/88 tests and scoped tab/restart verification. ENG-05.1 editor/scene/mobile CSS split and ENG-12.1 revision-checked isolated draft rehearsal in review. Full P0 acceptance unchanged.

PR #20 initial Linux performance check found a 3D undefined-color-helper regression; Windows, unit, offline/draft and DB suites passed. Corrected shared palette and added scene construction regression in review. Exact-head CI required.

PR #20 integrated at `819e5619` with 91/91 tests and scoped draft/scene verification. ENG-12.1 source/preview and scoped mode observation in review. Full P0 acceptance unchanged.

PR #21 remains in review: recurring CI failure, initial PWA controller timeout, second failed-job log unavailable. Added test-only offline install diagnostics; P0-03 and ENG-12.1 acceptance unchanged.

PR #21 integrated at `fc3d408a` with exact-head full CI; public repository (owner-approved), no runtime exposure. ENG-02.1 actual scoped lint/formatter in review; full P0 acceptance unchanged.

PR #22 integrated at `0e066e0f` with 93/93 and full exact-head CI. ENG-05.1 camera/overlay and ENG-02.1 expanded format/unused-binding scope in review. Full P0 acceptance unchanged.

PR #23 integrated at `a79ff531` with 97/97 and full exact-head CI. ENG-06.1 repository orchestration split, contract tests and expanded quality gates in review. Full P0 acceptance unchanged.

PR #24 integrated at `ee133954` with 102/102 and full exact-head/main CI. ENG-12.1 draft deletion revision fence and injected storage failure recovery in review. Actual quota and production UI remain open; full P0 acceptance unchanged.

PR #25 integrated at `43c1531d` with 105/105 and full exact-head CI. ENG-12.1 record-store split and feed atomicity in review; actual quota/production gates remain open.

PR #26 integrated at `9d24fd68` with 107/107 and full exact-head CI. ENG-12.1 incoming structural validation and expanded feed rollback tests in review; remaining release gates unchanged.

PR #27 integrated at `84991986` with 111/111 and full exact-head CI. ENG-12.1 bounded attachment transfer/recovery in review; aggregate memory, cache retention, actual quota and production gates remain open.

PR #28 integrated at `c04583ad` with 116/116 and full exact-head CI. ENG-12.1 operation-local attachment reuse and bounded base64 conversion in review; aggregate memory/cache retention/actual device and production gates remain open.

PR #29 integrated at `4f35be1e` with 119/119 exact-head and postmerge CI. Owner resumed P0-04/P0-05. Wave 1 actual editor draft recovery and physical plan projection/calibration in review; see [P0 closure register](P0-CLOSURE.md). Original P0 acceptance remains in force. P1–P4 remain deferred.

PR #30 integrated at `8bf4fba5` (123/123 full CI). P0 closure wave 2 review: repeated profile, draft journal race/recovery export/persistent process restart, mandatory debug APK build gate. P0-01/04/06/07 acceptance still partial; see P0-CLOSURE and PERFORMANCE-BASELINE.

PR #31 first CI: Linux/Windows passed, Android preparation failed before build (exit 127). P0-07 repair in same PR with explicit SDK root, validated installed tools and synthetic regression. All three new-head jobs required.

PR #31 integrated at `ff176cce` after all three jobs and postmerge CI passed; actual debug APK built/verified. P0 wave 3 review: legacy same-origin write fence and merge equality optimization, offline two-tab recovery and atomic storage tests; native SQLite, physical Android and owner cutover remain open.

PR #32 integrated at `b69dd935` (129/129 and three jobs + main CI passed). P0 wave 4 review: native SQLite record core candidate, real SQLite/IndexedDB parity and Android instrumentation emulator gate. No native activation, migration or full P0 acceptance.

PR #33 integrated at `d4c66f98` with 134/134 and actual Android SQLite emulator test. P0 wave 5 review: additive native rehearsal schema v2, independent draft CAS and session lifetime; 140/140 local. No native activation or full P0 acceptance.

PR #34 integrated at `4b77c353` with 140/140 and actual two native emulator tests. P0 wave 6 review: additive v3 isolated chunked binary cache, attachment integrity/repair and lifecycle fencing; 145/145 local. Native activation, reference externalization, backup/restore and physical testing remain open.

PR #35 integrated at `51b83057` with 145/145 and three native Android tests. Wave 7 review: native large attachment references in records, outbox and drafts; no bridge or activation. Full CI pending; see P0-CLOSURE and STATUS.

PR #36 initial CI stopped on format checks in Linux/Windows; Android emulator passed. Same PR repair adds full packed-row preflight and concurrent publication regression. Six new wave-7 tests await full CI; no merge until all three jobs pass.

PR #36 second CI still stops at one test file's Prettier check. Repair and failure-only formatter diagnostics in review; all three exact-head jobs required. P0-02/03/04/07/08 recovery acceptance refined in STATUS/HANDOFF; backup/restore and trusted bridge remain unimplemented.

PR #36 third format check: exact head `87ab89f6`, [CI 48539262628](https://github.com/man612/Simpul/actions/runs/48539262628), Android passed, Linux/Windows stopped at Prettier before unit tests. The failure-only diagnostic ran lockfile-pinned formatter and emitted exactly two hunks in sqlite-attachment-rows.test.mjs. Applied both verbatim with context verification; no test semantics, source, dependencies or gate changes. New exact-head three-job CI required. No backup implementation or owner store changes.

PR #36 merged `b8cb20e3` after all three exact-head jobs. P0-02/03/04/07/08 wave 8 review: real SQLite isolated backup/restore rehearsal, packed reference and chunk audit; four test groups pending full CI. Native activation and owner recovery remain open. See STATUS/HANDOFF.

PR #37 initial CI format failure repaired from identical Linux/Windows formatter output; independent quality and runtime diagnostic steps in review (ENG-02.1/P0-06). Recovery tests still await exact-head CI; no P0 acceptance change. See STATUS.

PR #37 second CI: all quality gates green on both OSes, 154/155 tests passed; exact missing-chunk assertion corrected. Reduced SQLite mechanism probe passed all three corruption branches and repaired copy. Full exact-head CI required; no P0 acceptance change.

PR #37 integrated at `b531207f`, 155/155 and all three jobs passed. Wave 9 P0-03/04/07/08 review: package-private native scoped command gateway, byte/row bounds and three new emulator scenarios; no registered plugin, trusted login or activation. All three exact-head jobs required.

PR #38 integrated `04e687b9` (155/155, six native tests). Wave 10 P0-03/04/07/08: staged native attachment streaming and atomic verified publication; three new emulator test groups in review. No bridge registration or active store switch. See STATUS.

PR #39 integrated `a833d48f`, 155/155 and nine native tests passed. Wave 11 P0-03/04/07/08 review: unregistered native record/file session composition, canonical bounded binary messages and revocation/response fencing; three new emulator groups. No trusted login, actual plugin or activation. Full CI required.

PR #40 initial CI: Windows/Android (12 native tests) green; Linux initial shell failure traced to registerSW.js ERR_NETWORK_CHANGED with 99/99 static audit. One tightly evidenced pre-edit bootstrap retry and classifier tests in review, all offline/replay checks and full CI remain mandatory. See STATUS.

PR #40 integrated `fe19b249` (158/158, 12 native tests). Wave 12 P0-06/07/08 review: bounded background session worker, reserved cleanup and three separate native test groups. Trusted identity, WebView delivery and activation remain open. All three exact-head jobs required.

PR #41 integrated `c27ef351` (158/158 JS, 15 native). Wave 13 P0-03/06/07/08 review: native grant validation and single-owner lifecycle; actual trusted credential verification, offline policy and registration remain open. Three new emulator test groups; full exact-head CI required.

PR #42 integrated `72c6edec`, 158/158 and 18 native tests. Wave 14 P0-03/07/08 review: authenticated rehearsal grant endpoint and native HTTPS resolver with verified credential-expiry bound, four JS and three emulator groups. Provider, live TLS, actual plugin and activation remain open. Full CI required.

PR #43 initial CI: 162/162 JS on both OSes and 21 native tests passed; only Prettier failed. Exact identical hosted formatter hunks applied, full exact-head CI required. No P0 acceptance change.

PR #43 integrated `82e0bba1` (162/162 JS, 21 native). Wave 15 P0-03/06/07/08 review: real Capacitor plugin instance and actual WebView transport rehearsal, one new emulator group. No normal registration, active-store cutover or real provider. Full exact-head CI required.

PR #44 initial CI: Linux/Windows green, Android 21/22; late plugin registration violated AndroidX lifecycle. Debug-only early builder registration and generated JS proxy rehearsal repaired; all three exact-head CI jobs still required. No P0 acceptance change.

PR #44 lifecycle repair CI: all 22 native tests and 162 JS passed, Android job cancelled 31 min after PASS during teardown. Bounded owned-emulator shutdown and synthetic cleanup regression in review. All exact-head jobs still mandatory.

PR #44 integrated `b8ffc307`, 162/162 JS, 22 native and bounded cleanup green. Wave 16 P0-03/06/07/08 review: app-wide cooperative staging lock, bounded slot and exact orphan recovery; local cross-process force-kill proof, three emulator groups including 25 MiB boundary. Full CI required; no active store switch.

PR #45 exact head `093865e40b357dc4ee8831a6684a76e4c4aba1b0`, [CI 48687263835](https://github.com/man612/Simpul/actions/runs/48687263835): all three jobs confirmed successful; merged `7dee7c01cdb8ae763b23929a8b9cd5d4fb204e72`. Checkpoint reports 162 JS and 25 native tests.

Wave 17 P0-03/04/06/07/08 review: actual JS transport adapter, one-operation admission, account/document result fence and verified file chunks; seven local simulated transport tests, high-level regression and actual WebView driver test pending full three-job CI. No acceptance upgrade or production activation. See STATUS and P0-CLOSURE.

PR #46 initial CI: 170/170 JS both OSes, formatting-only quality failure; Android build green, 24/25 native with generic WebView abort. Apply exact formatter hunks, preserve sanitized invalidation cause, add phase/shape diagnostics, close independently identified native worker-to-main delivery admission race with deterministic regression (26 native tests required). 8/8 local isolated JS tests passed; full exact-head CI mandatory. See STATUS/HANDOFF. No activation or P0 acceptance change.

Wave 17 PR #46 exact head `01416bc089444c5816ed9c77bc7530cd2a4c4405` [CI 48843989444](https://github.com/man612/Simpul/actions/runs/48843989444): 171/171 JS on both OSes, 26/26 native incl real WebView driver and worker ordering test, all three jobs passed. Integrated `c0753b162eca721ee3151981ed702c97a56b99b4`.

Wave 18 P0-02/03/04/06/07/08 review: native private VACUUM INTO snapshot, read-only logical audit and checksum-sealed non-overwriting recovery candidate. Local file probe passed, 29 native and 171 JS exact-head CI required. Actual owner restore and authorized activation remain blocked; no acceptance upgrade. See STATUS/HANDOFF.

Wave 18 PR #47 exact head `c98d19d7b51894ad2b6efed02f25a18bf511d495`, [CI 48851144251](https://github.com/man612/Simpul/actions/runs/48851144251): 171/171 JS both OSes, 29/29 native and exact JVM recovery probe, all three jobs green. Merged `a4070c0fcaffcd57d12795b450532cf0d965caea`.

Wave 19 P0-05/06 review: independently solve rectangular floor width and height from two measured reference distances using squared normalized deltas, reject nonpositive/contradictory solutions, short segments (<1% normalized length) and near-redundant squared direction equations (relative determinant <0.05). These are conservative engineering rehearsal thresholds, not survey tolerances. Existing one-distance mode retained; MapStudio optional checkbox captures four points and two distances, preview and existing optimistic original-record save. No stored points, walls, unknown fields or cable estimates rewritten. Axis provenance stored as two-distance-axes; scaleState rechecks evidence against dimensions, not certification. Unknown dimensions can use the new mode, still require independent measurements. Shared floor coordinate helper used by plan frame/geometry and 3D scene; centered X/Z mapping and numeric drag delta; preserve image aspect in 3D with centered contained plane, matching SVG meet convention. Reject cross-floor cable estimates in single-floor routeLength and malformed coordinates; 3D badge distinguishes illustrative fallback and unverified dimensions. No registered image transform, rotation, revision mapping, GLB registration, true multi-floor routing, perspective correction or measured mount claim. 2D/3D background image remains unregistered; old stretched 2D comparison retained. Existing user data and server/Android store unchanged.

Research: SVG viewBox and preserveAspectRatio meet (https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/preserveAspectRatio), affine mapping and three independent point pairs (https://docs.opencv.org/4.2.0/d4/d61/tutorial_warp_affine.html). Two distances constrain axis lengths, not translation/rotation/shear; no fake registration. Three additional JS test groups extend P0 foundations for valid landscape/portrait, mixed directions, ambiguous/contradictory evidence, stale metadata, 2D/XZ length equivalence and image aspect, cross-floor guard. Local Node 22.16 smoke-tested the mathematical helper before final sparse-array guard; full exact-head 174 JS and 29 native, pinned formatting/build/browser checks required. Full checkout and Prettier unavailable locally (DNS); no Android/physical survey or rendered browser verification locally. Existing one-distance browser regression retained and extended in the same disposable fixture to select four points, persist independent 30 x 10 m dimensions, and assert all other records unchanged; hosted execution still pending. Next: explicit image/model revision registration and performance/modularization audit. P0-05 not closed.

PR #48 initial CI repair (2026-12-12): exact head `9fa64af4abf36e7bbcb3eebc80762288c4cda933`, [run 48913686177](https://github.com/man612/Simpul/actions/runs/48913686177): Linux and Windows both passed 174/174 JS tests, but pinned Prettier reported identical five hunks across four files; build/browser stages blocked. Android still in progress at repair time. Apply all five exact formatter hunks, no logic/test/gate changes. Verify resulting blob hashes against both runners' formatter diff. Full exact-head three-job CI remains mandatory. Repeated formatting failures reflect inability to run the lockfile-pinned formatter before connector-only commits; do not claim manual formatting is verification. Prefer a real checkout with npm ci and npm run format:write, npm run test:quality, npm run test:unit before push (local/Codex environment); retain existing fail-closed CI and diagnostics. No P0 acceptance or user-data changes.

PR #48 second CI repair (2026-12-12): exact head `cca4740415ebb984b11c37b6f332c365b67399f3`, [run 48913894743](https://github.com/man612/Simpul/actions/runs/48913894743): Linux quality/format and 174/174 JS passed, actual browser regression failed at the new calibration checkbox (`locator.check` timeout; locator resolves, element not visible/stable). Android job passed; Windows still running when repair prepared. The one-distance path and previous draft regression completed before this failure. Source audit found bare checkbox without an established sized design-system control, global Tailwind preflight and mobile input transitions; exact computed-style cause was not captured and is not proven. Replace the bare native input with a full-width existing action/secondary button, accessible stable name and aria-pressed state, native keyboard activation, same reset of points/distances and busy guard. Browser test requires real unforced click, false-to-true pressed state, 0/4 point prompt and visible second distance field before retaining all four point picks, persisted 30 x 10 m and unchanged non-floor records. No timeout, force-click, skip, CSS reset, data migration or geometry algorithm change. Full exact-head Linux/Windows/Android gates required. Local full browser/formatter environment still unavailable. No P0 acceptance upgrade.

PR #48 third CI repair (2026-12-12): exact head `442060f859d5b65bc5c7a2541ca5bfc8cf113f9a`, [run 48914605369](https://github.com/man612/Simpul/actions/runs/48914605369): both OS quality/format and 174/174 JS passed, Android succeeded. Linux UI reached persisted independent calibration and passed method/width assertion but failed hardcoded height error <0.001 m (actual value not logged). Windows UI timed out waiting for 4/4 picks; exact lost-click target not logged. Both defects are in the browser test assumptions; application-level root causes not proven. Reduced local Chromium 144 / Playwright at 390 CSS px with fractional SVG screen position reproduced pixel quantization: 30.1362157 x 9.9304866 m despite exact 15 m/5 m residuals, showing sub-mm nominal expectation invalid for pointer-selected points. Separate reduced scrollable SVG probe passed locator-based position clicks and derived uncertainty intervals for three ratios (1000:560, 1000:700, 1000:333.333333), four actual clicks each. References: https://playwright.dev/docs/api/class-mouse , https://playwright.dev/docs/api/class-locator , https://playwright.dev/docs/actionability , https://developer.mozilla.org/en-US/docs/Web/API/SVGGraphicsElement/getScreenCTM . Replace raw absolute viewport clicks with nonforced locator position clicks (visibility/stability/hit testing and scrolling), wait for EACH point count; log intended position, pixel bound and actual persisted reference/dimensions in disposable fixture. Independently assert each selected point within one CSS pixel plus normalized rounding allowance (0.001 percentage point), reject unexpectedly coarse projection, exact reference distance residual <=1e-8 relative, exact metadata dimensions, uniform aspect and derived uniform multiplier interval, and nominal independent width/height bounds derived from squared-distance inequalities and measured screen uncertainty. Existing exact mathematical fixture (30 x 10 etc.), actual save and unchanged other records gates retained. No timeout increase, force click, skip, production runtime change, data migration or relaxed arbitrary tolerance. Full app/pinned Prettier unavailable locally; all exact-head CI still required. No P0 acceptance upgrade. Do not infer physical measurement accuracy from synthetic browser clicks.

Wave 19 PR #48 exact head `e4780afa28d3dac95e7cdf006d0fe53b375efbd4` [CI 48915562494](https://github.com/man612/Simpul/actions/runs/48915562494): 174/174 JS both OSes, 29/29 native and full browser calibration both OSes (identical 29.99940001199976 x 9.99060882770196 m, exact reference-distance checks and pixel-derived bounds), all jobs passed. Merged `97505312a2f4ec5ad5d07efffc5d3d550c578006`.

Wave 20 P0-01/06 review: historical 20-run profile and five-run Windows exploratory baseline identify scene open/selection and legacy save as expensive scenarios; last exact-head Linux one-sample smoke on 6,170 records, same fixture hash, Xeon 6975P/4 CPUs, SwiftShader, memory fixture: scene open 830.64 ms, save 1187 ms (one sample not comparable tail or A/B). Source audit found scene-painter sorting all anchors every paint even camera-only orbit/zoom and projecting disabled/invisible pins. Extract small anchor-order helper: cache one sorted array per build array identity/length and selection, preserve exact selected/warning/locale comparator and input ordering, clear on pin disable/teardown. Build resets anchor array and immutable priority fields; GLTF callbacks only change geometry, not priority. Disable/invisible pins still get hidden, untabbable and noninteractive, but skip projection; collision query only in-bounds and transform string only visible. Preserve rendering, selection, hidden-count timer, collision rule, camera, animations and all records. No claim measured whole-app speedup; priority caching reduces repeated sorts for unchanged input from 121 to 1 on 1,000 synthetic anchors. Add exact helper unit test and extend existing scene-painter test, report pinOrderSorts and pinProjections and assert orbit/zoom not sorting or rebuilding in existing perf scenario. Hosted Linux profile changes 1 to 5 measured iterations plus discarded warmup and retains synthetic report artifact for 7 days; print heap percentiles in addition to existing readiness/frame/task metrics. Prior smoke warmup+one took ~33 seconds, 5+1 estimated ~100 seconds on same host; no timeout/gate weakening. Report only; p95 at n=5 is max. Existing user data and UI design unchanged.

Local connector V8 pure probe executed exact helper source and checked comparator parity, 121 calls/1 sort, selection, array replacement, append and clear. No elapsed speed claim. Full checkout and pinned Prettier unavailable (GitHub DNS, no local dependency install), no actual Three/browser/full profile run locally. Require 175 JS, 29 native and all existing exact-head quality/build/browser/PostgreSQL/Android gates plus 5-sample profile. New retained synthetic artifact only, never owner records. React production commit profiling, actual CPU/GPU/frame/memory A/B, physical Android, owner Windows Podman and true recovery gates remain open. No P0 acceptance upgrade. Next: use retained report to prioritize further responsibility splits and physical/release audit; do not claim 120 Hz.

## 2026-12-12 — P0 closure wave 21 audit

PR #49 exact head `eeae8bfb3f8a116aee72985a4a0b3a76919ae5d8`, [CI 48919337534](https://github.com/man612/Simpul/actions/runs/48919337534): all three jobs succeeded (175/175 JS both OSes, 29/29 native, full browser and Linux PostgreSQL/staged sync/cutover/rollback). Verified merged main `9f806ae16e6429fab42475c284ae152be1a148bd`. Five measured Linux samples across all 19 scenarios, one discarded warmup, same 6,170-record synthetic fixture. Scene orbit/zoom no repeated sorting or geometry rebuild assertion passed. See PERFORMANCE-BASELINE for logged results, [synthetic artifact](https://github.com/man612/Simpul/actions/runs/48919337534/artifacts/16593037808) expires after 7 days. Not a controlled A/B or physical FPS claim.

[Current P0 release evidence audit](P0-RELEASE-EVIDENCE.md) separates all eight original acceptance packages, actual activation vs rehearsal, safe Windows Podman commands, owner-private recovery, trusted integration and physical device gates. Normal MainActivity remains unregistered, normal app mode is legacy/record IndexedDB rather than native SQLite, server runtime is local unscoped composition; source manifest allowBackup=true requires explicit backup/extraction review. No actual owner data, endpoint/provider choice, production activation or device results. 21 estimated delivery waves are NOT 100% P0 acceptance. All eight packages still have outstanding release gates. Continue code-only P0 work while obtaining authorized workstation/device evidence and owner choices; P1–P4 remain deferred. Documentation-only review; no runtime or test changes. All existing CI gates remain intact.

## 2026-12-12 — P0-05 revision-aware calibration (review, after wave 21 audit)

Base code: integrated main `9f806ae16e6429fab42475c284ae152be1a148bd`; branch is stacked on unchanged documentation-only PR #50 head `e3300db7f55635003283d3119131271d3505d477` while its CI runs. Do not integrate this PR before #50 passes and merges; verify main and exact head again. No source changes from #50 itself.

Source audit: calibration previously saved only normalized distance and dimensions. Replacing the embedded background did not invalidate image evidence; independent axis scale also changes contain projection even with identical source. Store optional versioned `planScale.referenceSource` at explicit calibration save: SHA-256 of exact UTF-8 embedded image URI (including MIME/encoding, not a signature or byte-canonical file hash), pre-calibration floor aspect, contain projection; no duplicate attachment. Absent image distinguished from unsupported/unverifiable. Hash only embedded `data:image/` URI up to 3,000,000 UTF-16 code units; external URLs not fetched, failures including unavailable secure-context WebCrypto are unverified, not proof. This cap covers normal 2 MB upload in MapStudio; older larger images may remain unverified. Hash once on explicit save and on changed image/expected digest in each mounted view; effect cancellation and exact background equality prevent stale asynchronous display. Keep original-record optimistic guard. Force contain when entering calibration and disable stretch comparison during calibration; no old point migration. Plan and studio explicitly flag unbound/changed/unknown source, changed aspect, pending verification or legacy stretched projection; even same revision remains unregistered. 3D dimension badge flags unverified image evidence, model remains illustrative. Original mathematical dimensions and prior calibration retained; changed ratio is conservatively flagged even when an image might still align. No affine registration, rotation, correspondence mapping, intrinsic image validation, GLB registration, estimate migration, owner data change or physical accuracy claim.

References checked: https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest (secure context, entire input in memory); https://www.w3.org/TR/SVG/coords.html and https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/preserveAspectRatio (image fitting in positioning rectangle). Three new pure domain tests and extended real browser regression: independently hash fixture URI, verify persisted calibration, changed projection, actual synthetic image upload preserves earlier dimensions/evidence/all other records and flags changed source. Expected 178 JS, 29 native; all exact-head quality/build/browser/DB/profile/Android gates required. No full local dependency checkout/pinned formatter or app browser test available. No P0 acceptance upgrade. Next: explicit user-confirmed image-to-floor correspondence/rotation and revision-bound 3D registration, without automatic geometry migration.

Verification follow-up: PR #50 all three exact-head CI jobs passed ([48920566912](https://github.com/man612/Simpul/actions/runs/48920566912)); merged and verified main `57d0e46e392de2c720f1a792c3e52236823ca31c`. Local Node 22.16.0 `node --test tests/plan-reference.test.mjs` passed 3/3, using exact repository blobs for all five files: plan-reference aa31e2b6, test 349e0f08, floor-frame 26284f64, floor-coordinates 4d19d391, geometry df08f8ff. This exercises actual WebCrypto and domain dependencies, not React/browser integration. Full pinned formatter and hosted exact-head gates still pending. No P0 acceptance change.

PR #51 format repair: exact head `2401ef153d02fe21bfd95b671f95aec507669838`, [CI 48921682016](https://github.com/man612/Simpul/actions/runs/48921682016). Both Linux and Windows passed 178/178 JS tests, but pinned Prettier rejected one JSX whitespace line in Plan.jsx; full browser gates did not run. Applied the identical hosted formatter hunk from both logs and verified resulting Git blob `75da16e68d05e84c0b9d5d243897ccd6fb533152` matches both runner diff prefixes before push. No runtime logic, test assertions or gate changed. Android status and complete exact-head CI must still be checked; no P0 acceptance change. Local full pinned formatter remains unavailable.
