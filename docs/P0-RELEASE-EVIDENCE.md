# P0 release evidence audit — wave 21

2026-12-12. Source inspected at main `9f806ae16e6429fab42475c284ae152be1a148bd`. This is an acceptance ledger, not production activation or a new product roadmap. The estimated 21 waves were work batches, never a denominator for release acceptance. Original task IDs and ROADMAP acceptance remain authoritative.

## Exact integrated evidence

PR #49 head `eeae8bfb3f8a116aee72985a4a0b3a76919ae5d8`, [CI 48919337534](https://github.com/man612/Simpul/actions/runs/48919337534), all three jobs completed successfully. Merged and verified main `9f806ae16e6429fab42475c284ae152be1a148bd`. Linux job 150454291418 and Windows job 150454291430 each passed 175 JS tests, quality/build and browser regressions. Native job 150454291135 passed 29 instrumentation tests and APK verification. Linux additionally passed disposable PostgreSQL and staged record sync, cached-shell restart/lost response, conflict, cutover, file transfer/thumbnail and rollback. These are isolated synthetic results, not owner deployment, physical phone or actual customer data.

## Acceptance ledger

| ID | Integrated and verified evidence | Still required before full acceptance |
|---|---|---|
| P0-01 | Linux/Windows portable build/UI; Linux disposable DB; repeated 19-scenario profiles, heap snapshots, long tasks and frame gaps; latest five-sample report below | Windows Podman isolated DB; comparable A/B on same hardware/fixture/browser; render/React commit instrumentation and physical workload, separate field INP if applicable |
| P0-02 | 17-kind synthetic inventory/migration and rollback, unknown field/ID preservation, exact file parity; PostgreSQL identity and data restore; native candidate checks | Owner-local actual inventory, explicit provenance and relationship review, verified backup in separate restore target, live migration approval |
| P0-03 | Staged per-record server/IndexedDB storage, bounded feed, CAS, replay/outbox, tombstones, separate binary transfer, thumbnail, cutover and rollback; native SQLite/IndexedDB parity, candidate recovery and native bridge rehearsal | Trusted composition, durable recovery publication and maintenance exclusion, aggregate quotas/retention; actual owner backup/cutover/rollback decision and physical failure drills. Default legacy saves still send whole workspace |
| P0-04 | Actual persistent Chromium restart and offline editor draft, resume/export/discard, injected storage failures, stale-base and legacy-tab fence | Physical process kill/reopen, OS eviction/quota, stale draft conflicts/account lifecycle and retention on actual device |
| P0-05 | Independent rectangular axes and uniform calibration, normalized-point preservation, 2D/3D aspect and shared coordinates, exact reference lengths, pixel-bounded browser picks on both OSes | Explicit image/model registration, rotation/revision mapping, physical measurement verification and review of dependent estimates. No coordinate migration or survey certification |
| P0-06 | Scene lifetimes, indexing and pin broad phase; anchor-order reuse tested through orbit/zoom; structural equality parity and isolated computation benchmark; quality gates and repeated profile | Same-environment measured A/B, targeted remaining app/editor/scene boundaries, actual React commits and device frame/memory/GPU behavior |
| P0-07 | Real APK build, 29 native instrumentation tests, staged SQLite transport in packaged debug WebView; JS driver/session, scoped file/draft/core and recovery candidate | Normal activity has no production registration; choose trusted endpoint/session composition and native store lifecycle; actual secure device offline/restart/sync, physical 60/120 Hz tests; no owner data migration |
| P0-08 | Synthetic scoped authorization, nine HTTP routes, viewer denial, identity unlink/revocation, restore and file isolation; unmounted grant and native HTTPS resolver | Chosen real identity provider, trusted endpoint and TLS, verified per-project/object authorization, secure token storage and navigation/origin, logout/revocation, explicit backup/extraction policy and tested owner recovery; approved exposure only |

All eight packages have integrated evidence and unresolved acceptance gates. Do not count rows or waves as a release percentage. P1–P4 remain deferred under current maintenance priority.

## Verify actual activation, not directory names

At the audited SHA:
- `src/main.jsx` chooses legacy App or RecordSyncApp using server /api/workspace/mode and a cached mode key (or explicit test build), not authenticated account identity. The normal legacy path uses IndexedDB. `src/record-sync/RecordSyncApp.jsx` invokes openRecordWorkspace, not the standalone native SQLite driver. Record mode is a staged, reversible owner decision, not automatically enabled by native rehearsal.
- `server/runtime.mjs` defaults to createApp, postgresWorkspace and postgresRecordSync; `server/app.mjs` mounts local workspace routes and optionally the fixed record repository. It is not the isolated protected composition. Keep host mapping loopback only. Never expose this local API as multi-user.
- `android/app/src/main/java/id/simpul/fieldbook/MainActivity.java` extends BridgeActivity with no production plugin registration. Debug-only instrumented transport is evidence of a working boundary, not the normal APK storage selection. `capacitor.config.json` specifies appId, appName, webDir only, not a verified remote HTTPS endpoint.
- Source `android/app/src/main/AndroidManifest.xml` has allowBackup=true. This is an explicit security review item, not proof of actual OS extraction or a decision to erase backups. Inspect merged manifest and Android-version-specific backup/data-transfer policy, including database and credential exclusions, before real account storage. Do not change recovery behavior blindly.
- `src/record-sync/scoped-session.js` calls itself rehearsal-only and requires a trusted identity caller. A cached partition or supplied account/workspace header is not authentication. Production identity/role/project/object checks must be bound server-side to a verified principal and every protected request. Keep legacy and protected composition separate.

## Evidence collection in owner-controlled environment

A. Safe synthetic workstation check (P0-01/06). Use a clean separate checkout at a verified main SHA; do not reset dirty working tree F:\PROJECTS\Simpul. Node 24 and existing npm lockfile, Podman CLI machine and dedicated temporary test fixtures only. Commands, in order:

```powershell
git status --short
git rev-parse HEAD
node --version
npm ci --no-audit --no-fund
npm run test:quality
npm run test:unit
npm run build
npx playwright install chromium
npm run test:ui
npm run test:db -- --engine=podman --browser
npm run test:sync-db -- --engine=podman
npm run build:record-sync-test
npm run test:sync-browser -- --engine=podman
npm run test:sync-cutover -- --engine=podman
npm run test:perf -- --engine=podman --samples=20 --trace
npm run audit:source-size
```

Existing test harness makes its own disposable database/profile and ignores inherited DATABASE_URL. No Start-Simpul.ps1, seed --apply, production database/volume deletion or migration commands in this procedure. Stop on unexpected error; preserve exact logs locally, redact before sharing. Record git SHA, OS/CPU/memory/versions, fixture hash, backend, scenario samples and omissions. Use comparable baseline and candidate on same machine/flags/fixture, alternating clean runs where practical; avoid concurrent work. Normal production build does not capture React commit counts; treat that as a separate instrumentation task. No claim of a 120 Hz pass from Chromium headless. A machine without Podman/SDK should report blocked, not silently skip.

B. Owner recovery gate (P0-02/03/08). No live command executed by this audit. Before any migration, ask owner to authorize scope, private destination and maintenance window. Freeze writers with a documented procedure; inventory all original IDs/record kinds/relationships, files and opaque fields; note pending unsent changes and conflicts on each client. Preserve original database and previous application image. Produce backup with access restrictions and checksums, verify independent restore in a separate isolated database (not original volume), compare counts, IDs, links, binary hashes, revisions and replay history; test one read/write on restored copy and explicit rollback procedure. Owner signs off recovery point and acceptable downtime after results. Do not upload backup, raw inventory, customer identifiers, actual files, credentials or private logs to repository/CI. Do not auto-apply cutover or delete source.

C. Trusted integration gate (P0-03/04/07/08). Provider and deployment choice require owner decision, not assumption. Prepare an isolated synthetic protected environment; implement trusted session bootstrap, verified HTTPS origin, safe logout/revocation, token handling, actual Android owner/bridge integration, aggregate resource/retention policy and audited recovery lifecycle before selecting native storage. Test two accounts/workspaces and roles, wrong project/record/file, stale session, cross-account offline isolation, reconnect, replay and denial. Explicitly review unresolved authorization and retention, Android backup/extraction rules and active data compatibility. If an active operation may have committed, reconcile old scope, do not retry with new credentials. Never expose existing unscoped localhost service or enable cleartext as a shortcut. Gate any real owner migration on B.

D. Physical device gate (P0-04/05/06/07). Use synthetic build/data first and record exact APK SHA, model, Android/WebView versions, screen mode and actual refresh rate, thermal/power state and test environment. Test offline cold launch, local save and draft, process kill/reopen (not clear storage/uninstall), reconnect/acknowledge, interrupted attachment, conflict and recovery/export, low storage/quota in disposable environment, account switching after C. Repeat navigation, drag, 2D pan/zoom, 3D open/orbit/zoom/selection at 60 Hz and 120 Hz where hardware supports it. Measure frame intervals/p95/max, jank, process memory and CPU/GPU where supported; budgets 16.67 ms at 60 Hz and 8.33 ms at 120 Hz are targets, not guarantees. Validate a physically measured rectangular plan, independent distances, image/model reference and revision checks; mark estimated/unverified cases. Do not claim life-safety compliance or surveyed dimensions. Preserve existing data, never test destructive device operations on owner's only copy.

## Sequence after the 21-wave batch

1. Continue code-only P0 tasks that can be tested in isolated CI: explicit revision-bound image/model registration and estimate provenance; remaining responsible splits and controlled profiling instrumentation; resource budgets/retention and trusted recovery lifecycle. Use actual measured bottlenecks, not file-size-only refactors.
2. Run A on owner's workstation (or authorized equivalent), in parallel with non-mutating planning of B and C. Provider choice and actual owner-data scope are decisions, not implementation defaults.
3. Implement and verify C with synthetic deployment; run D with actual hardware and synthetic data. Do B before any approved owner-data transition. All relevant original acceptance criteria must have concrete evidence. No production activation solely because CI is green.
4. Review all eight gates again; only declare P0 complete or prioritize P1 after remaining requirements are resolved or explicitly re-scoped by owner with documented risk.

No new source changes in wave 21 audit, no owner access, no data mutation, no provider selection, no physical device run. Documentation is an actionable register, not a completed release.

## 2026-12-12 — P0-05 revision-aware calibration (review, after wave 21 audit)

Base code: integrated main `9f806ae16e6429fab42475c284ae152be1a148bd`; branch is stacked on unchanged documentation-only PR #50 head `e3300db7f55635003283d3119131271d3505d477` while its CI runs. Do not integrate this PR before #50 passes and merges; verify main and exact head again. No source changes from #50 itself.

Source audit: calibration previously saved only normalized distance and dimensions. Replacing the embedded background did not invalidate image evidence; independent axis scale also changes contain projection even with identical source. Store optional versioned `planScale.referenceSource` at explicit calibration save: SHA-256 of exact UTF-8 embedded image URI (including MIME/encoding, not a signature or byte-canonical file hash), pre-calibration floor aspect, contain projection; no duplicate attachment. Absent image distinguished from unsupported/unverifiable. Hash only embedded `data:image/` URI up to 3,000,000 UTF-16 code units; external URLs not fetched, failures including unavailable secure-context WebCrypto are unverified, not proof. This cap covers normal 2 MB upload in MapStudio; older larger images may remain unverified. Hash once on explicit save and on changed image/expected digest in each mounted view; effect cancellation and exact background equality prevent stale asynchronous display. Keep original-record optimistic guard. Force contain when entering calibration and disable stretch comparison during calibration; no old point migration. Plan and studio explicitly flag unbound/changed/unknown source, changed aspect, pending verification or legacy stretched projection; even same revision remains unregistered. 3D dimension badge flags unverified image evidence, model remains illustrative. Original mathematical dimensions and prior calibration retained; changed ratio is conservatively flagged even when an image might still align. No affine registration, rotation, correspondence mapping, intrinsic image validation, GLB registration, estimate migration, owner data change or physical accuracy claim.

References checked: https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest (secure context, entire input in memory); https://www.w3.org/TR/SVG/coords.html and https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/preserveAspectRatio (image fitting in positioning rectangle). Three new pure domain tests and extended real browser regression: independently hash fixture URI, verify persisted calibration, changed projection, actual synthetic image upload preserves earlier dimensions/evidence/all other records and flags changed source. Expected 178 JS, 29 native; all exact-head quality/build/browser/DB/profile/Android gates required. No full local dependency checkout/pinned formatter or app browser test available. No P0 acceptance upgrade. Next: explicit user-confirmed image-to-floor correspondence/rotation and revision-bound 3D registration, without automatic geometry migration.

Verification follow-up: PR #50 all three exact-head CI jobs passed ([48920566912](https://github.com/man612/Simpul/actions/runs/48920566912)); merged and verified main `57d0e46e392de2c720f1a792c3e52236823ca31c`. Local Node 22.16.0 `node --test tests/plan-reference.test.mjs` passed 3/3, using exact repository blobs for all five files: plan-reference aa31e2b6, test 349e0f08, floor-frame 26284f64, floor-coordinates 4d19d391, geometry df08f8ff. This exercises actual WebCrypto and domain dependencies, not React/browser integration. Full pinned formatter and hosted exact-head gates still pending. No P0 acceptance change.
