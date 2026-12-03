# Local + Codex Cloud development

## Baseline commands (verified from package.json and Containerfile)
Node 24 is used by Containerfile; npm lockfile authoritative. Scripts: npm ci --no-audit --no-fund; npm run build (prebuild generates viewer meshes); npm run dev (predev same, Vite API proxy to localhost:4290); npm start (Fastify serves dist, needs DATABASE_URL); npm run android:sync (build + cap sync android). React 19, Vite 7, Motion 12, Three 0.185.1, Capacitor 8, Fastify 5, Drizzle 0.45, PostgreSQL 17. Check actual package versions on current HEAD; don't upgrade by default.

## Windows owner environment
F:\PROJECTS\Simpul. Use Podman CLI, not Docker Desktop. Start Podman machine if needed; podman build -t localhost/simpul:0.1 . ; powershell -ExecutionPolicy Bypass -File .\Start-Simpul.ps1. App http://127.0.0.1:4290, containers simpul-app and simpul-db, network simpul-net, volume simpul-db-data. Existing script generates local .env password if absent and replaces app container, not DB volume. Never remove volume or reset real data; no public port. Before deployment verify git status/HEAD and backup with recovery procedure if migration. Tag prior image for rollback. Do not commit generated dist, local logs, .env, backup or customer data.

## Codex Cloud environment
Select private man612/Simpul repository, latest main as base, connected GitHub access. Environment should use Node 24 (or compatible lockfile-supported version), setup command npm ci --no-audit --no-fund. Run npm run build first. Cloud has no F: drive, local Podman volume, Windows browser exe or physical Android by default. Don't invent access. If dependencies/network unavailable report actual errors. Cloud agent may use a provisioned PostgreSQL 17 service or isolated test container if supported; no production DB. Example with Podman when available: create unique disposable test container name and random password, loopback-only port, use DATABASE_URL pointing at it, npm start in test environment; seed synthetic fixtures only. If no Podman/Postgres, unit/build/DOM mock tests are still useful, clearly mark DB integration skipped. Do not substitute a different production database. Do not make external network requests from generated test fixtures.

## Existing tests and portability
Root scripts include context-live-test.cjs, refined-ui-test.cjs, industrial-motion-test.cjs, engineering-test.cjs, scene-test.cjs, mount-ui-test.cjs, interaction-test.cjs, etc. Some assume Windows sibling repos' Playwright, Edge path and fixed :4290; inspect before running. Some write/remove synthetic fixtures against API. No npm test script or declared Playwright dependency at baseline. Never run fixture/cleanup scripts against production blindly. P0-01: add pinned test dependencies, isolated temp DB/fixture, configurable base URL/browser, portable runner, deterministic pure node tests and CI. Keep fixture IDs scoped, cleanup only owned synthetic data; no testing against private customer data. Existing scripts can be adapted rather than discarded.

## Test matrix
- Build, static imports, no missing assets (catalog key -> file -> HTTP image, load/failure fallback), unit functions and validation.
- Server API success/errors/revision conflict/idempotency/retry/offline migration; rollback, restart, backup restoration and file checksum.
- Browser 320x568, 390x844, 1280x900 + landscape, keyboard, theme, long labels, scroll, mouse/touch, keyboard focus/escape/back, modal rapid open/close and nested drag, reduced motion; route/3D import and fallback.
- Real end-to-end task journeys in PRODUCT-SPEC. Tests must assert results, not merely screenshot.
- Android actual APK and device validation separate; if unavailable mark SKIPPED. Do not assume npm build is an APK.
- Security/accessibility: actual contrast, target size, focus/drag alternatives, no secrets, auth/access scope for remote, validated imports and privacy.

## Performance method
Use identical fixture, browser/device, version, viewport, network/cache, rendering mode and interaction sequence for comparisons; record cold/warm repeated samples (e.g. >=20 where practical), p50/p95/max and sample counts. Distinguish rAF interval, frame work, input latency/INP, React commit, long task and GPU metrics. Chrome Performance/React Profiler/WebView debugging; trace storage JSON parse/serialize, render/mount, image decode, layout, 3D build/draw/label work. 60Hz 16.67ms, 120Hz 8.33ms budgets; test physical refresh/thermal conditions. Target responsive immediate feedback, no visible jank; INP <=200ms p75 is web metric target, not frame FPS. A performance claim requires environment and evidence, compare tail latency too. Don't optimize by hiding controls or dropping functionality. Preserve reduced-motion and motion rules.

## Git / handoff
Before work check latest main and status, choose task ID. Branch/PR from latest main, avoid concurrent edits to migration files, report conflicts. Review diff, test results and user-facing change. Commit, update STATUS and append HANDOFF; merge via authorized workflow, verify remote main SHA. If cloud creates branch/PR only, say main not merged. Owner can use local git fetch origin; git merge --ff-only origin/main on clean tracked main (preserve untracked files); never force pull. Rebuild local Podman for runtime changes after merge; documentation-only changes need no restart.
