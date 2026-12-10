# Software Engineering Roadmap

Current priority: software maintenance before product expansion. [Master](../ROADMAP.md) retains 27 original work packages and acceptance. ENG IDs are stable engineering epics for coordination. Status of old work stays in master/STATUS; new child work is listed here. A prerequisite is not evidence of completion. [Standards](../SOFTWARE-ENGINEERING.md) are the contract; [source audit](../SOFTWARE-AUDIT.md) explains why.

| Epic | Scope and measurable completion criteria | Original package links |
|---|---|---|
| ENG-01 Repository/modules | Deterministic paths, separate active tests/diagnostics/tooling; remove reverse runtime imports; domain ownership and module public APIs; no broken imports or features | P0-06 |
| ENG-02 Code standards | Formatting convention plus scoped formatter/lint; generated/vendor exclusions, no broad disable or unrelated diff; CI enforces agreed scope | P0-01, P0-06 |
| ENG-03 Types/data contracts | Existing JS gradually checked; strict new shared contracts and runtime validation; unknown vs zero/NA distinct; compatibility fixtures | P0-02, P0-05, P1-03 |
| ENG-04 Domain logic | Pure calculations, geometry, lifecycle and validation separated from React/DB; deterministic edge-case and golden tests | P0-02, P0-05, P0-06, P2-05 |
| ENG-05 Frontend boundaries | App composition, feature-local state, hooks, shared design components; measured rerenders and unchanged workflow/interaction | P0-06, P1-01, P1-05 |
| ENG-06 Backend boundaries | Fastify composition/routes separated from application and data adapters; stable API errors and lifecycle; injection tests plus real DB | P0-03, P0-08 |
| ENG-07 Database/migrations | PostgreSQL stays; schema versions, constraints, transaction invariants, stable IDs; reversible synthetic migration and owner-approved live gate | P0-02, P0-03, P1-03 |
| ENG-08 API compatibility | Versioned contracts, input validation, errors, replay/limits, supported old clients, negative tests; generated OpenAPI if justified | P0-03, P4-01, P4-03 |
| ENG-09 Auth portability | Internal user/identity mapping, provider adapter and verified sessions; tested migration/fallback without losing ownership; no provider selection yet | P0-08, P4-03 |
| ENG-10 Authorization | Workspace/project scope, deny by default, server-side checks, cross-tenant denial tests; offline cache separation | P0-08, P4-03 |
| ENG-11 File/storage portability | Stable file IDs/hash, blob metadata, bounded upload/thumbs, isolated provider contract and restore parity; no silent missing files | P0-03, P3-04 |
| ENG-12 Offline/sync | Durable data/outbox/drafts, conflict/replay/atomicity/cursor correctness; forced restart, loss/recovery, rollback tests | P0-03, P0-04, P0-07 |
| ENG-13 Platform | PWA/Android adapters, capability checks and secure endpoints; actual APK/restart/offline/device verification | P0-07 |
| ENG-14 Deployment | Validated environment config, OCI container, Linux/Windows procedure, health/rollback, same app across local/VPS/managed hosts | P0-07, P0-08 |
| ENG-15 Performance | Comparable fixture/device traces, actual bottleneck first; p50/p95/max, memory, responsiveness; regressions and physical refresh tests | P0-01, P0-06, P0-07, P2-02 |
| ENG-16 Testing | Unit/contract/integration/UI/negative/architecture suite, synthetic fixtures, real Postgres, cross-platform CI; deterministic test evidence | P0-01, P0-02, P0-03 |
| ENG-17 Security | Threat model, ASVS/MASVS relevant checks, TLS/authz/input/file/resource/secret/privacy safeguards; no public access before gate | P0-08, P4-03 |
| ENG-18 Diagnostics | Structured errors/logs, request/operation correlation, redacted logs, useful failure telemetry; no private files or tokens | P0-06, P0-08, P4-03 |
| ENG-19 Recovery | Owner backup/restore drill and isolated cross-host restore; data/file counts, byte hashes, links, RPO/RTO defined, rollback | P0-02, P0-03, P0-08 |
| ENG-20 Supply chain/license | Lockfile, reproducible dependency review, vulnerability/license triage, provenance; preserve AGPL/NOTICE/assets | P0-01, P0-08, P2-04, P4-02 |
| ENG-21 CI/release | Required green checks on current SHA, reproducible clean checkout, isolated DB/browser, pinned inputs, protected branch policy reviewed | P0-01, P0-06 |
| ENG-22 Developer experience | One command path for setup/tests, safe config example, module maps, decision records, actionable errors, no local path assumptions | P0-01, P0-06 |
| ENG-23 Agent governance | Read actual main/status, narrow task, test/rollback/evidence, handoff, no speculative rewrite; direct work when owner requests | P0-06 |
| ENG-24 Architecture fitness | Executable runtime import boundaries, contract parity, later cycle/public API/bundle gates; positive/negative scanner tests and explicit scope | P0-01, P0-06 |

## Ordered maintenance backlog

| Child ID | State | Work and exit gate |
|---|---|---|
| ENG-01.1 | VERIFIED / integrated (PR #6; CI 47788066032) | Move four active browser regression scripts; one registry for names/paths, preserve safety assertions and cwd. Linux/Windows suite green on exact final head. |
| ENG-24.1 | VERIFIED / integrated (PR #6; CI 47788066032) | Isolate shared file layout, record kinds and batch limit; server migration helpers under server; no runtime reverse imports. AST gate in npm test, migration and sync suite still green. |
| ENG-22.1 | VERIFIED / integrated (PR #6; CI 47788066032) | Split tracks, restore original acceptance, canonical status and reading map. Validate IDs, links, ignore allowlist; no completion claim until merged. |
| ENG-01.2 | VERIFIED relocation and isolation (PR #7); manual scenario coverage remains open | Inventory remaining root tests and diagnostics, relative imports/cwd, output paths, historical mutation script; relocate by purpose with compatibility where needed. Keep dangerous source-edit scripts out of normal runner. Do not delete untested historical tools. |
| ENG-02.1 | IN PROGRESS — EditorConfig and mandatory syntax gate integrated (PR #13); registry-backed ESLint 10 and scoped Prettier integrated (PR #22); expanded format/unused binding scope integrated (PR #23); repository scope integrated (PR #24) | Choose scoped formatter and lint configuration after measuring baseline; first clean diff on a small pure module, separate format from behavior. Review licenses and lockfile. Add ratchet for changed/new files; no repo-wide churn. |
| ENG-24.2 | IN PROGRESS — PR #7 established zero literal cycles; new review enforces zero baseline; full package/alias/computed graph remains open | Full resolved dependency graph, identify and break cycles, public module APIs, missing import checks. Compare maintained dependency-cruiser with existing AST gate; measure overhead/aliases before adoption. No duplicate rule engines without need. |
| ENG-03.1 | VERIFIED scoped slice (PR #7; CI 47797727498); expand types later | Add narrow checked shared contract scope, prefer TypeScript for new typed boundaries or JSDoc/checkJs bridge; preserve Vite and Node resolution. Distinguish compile-time types from runtime validation. |
| ENG-04.1 | VERIFIED extracted slice (PR #7 and #8; CI 47962820753) — future semantic corrections separate | Extract calculator math and form validation from UI with characterization tests before semantic corrections; split behavior fixes into separate task IDs. Do not add product features. |
| ENG-04.2 | IN PROGRESS — route/coverage and plan room geometry integrated; calibration still open | Extract plan/route/scene geometry pure helpers from visual workspace with current-coordinate and migration fixtures; preserve current behavior before P0-05 corrections. |
| ENG-05.1 | IN PROGRESS — scene lifecycle and workspace-state/index slice integrated (PR #11); context screen split integrated (PR #17); building-cover extraction integrated (PR #18); five category extractions integrated (PR #19); editor/scene/mobile CSS splits integrated (PR #20); camera/overlay boundary integrated (PR #23); further UI boundaries/profiling remain | Profile App state and subscriptions; split feature selectors, context UI, record editor, workspace and visual components one at a time; no global state library rewrite. |
| ENG-06.1 | IN PROGRESS — consistent record/feed read transactions integrated (PR #14); repository orchestration split integrated (PR #24); remaining security validation open | Separate record-sync repository transaction helpers, route schema and application orchestration; tests for replay, rollback and errors. No schema change solely for refactor. |
| ENG-15.1 | IN PROGRESS — scene ownership/input equality integrated; mixed one-sample performance observations; repeat profiling and physical tests pending | Repeat P0-01 baseline after stable merge; compare same fixture and environment; profile 3D, forms, navigation and serialization, then fix measured bottleneck. |
| ENG-21.1 | OPEN | Review CI branch settings/required checks, action pinning, cancellation and test artifacts; test no customer data. Do not change repository protection/admin settings without explicit owner agreement. |
| ENG-17.1 | IN PROGRESS — local configuration/runtime and draft threat model integrated; remote security gate open | Threat model and config validation, secrets, recovery; security gate before network exposure, no provider provisioning. |
| ENG-09.1 | IN PROGRESS — typed principal contract integrated; persisted identity rehearsal integrated (PR #15); no live authentication | Draft auth adapter ADR and capability matrix (Firebase/Clerk/Supabase/Keycloak as candidates); stable internal identity and synthetic migration/re-login tests; owner chooses provider later. |
| ENG-10.1 | VERIFIED scoped repository/permission rehearsal (PR #16); full authz acceptance open | Identity/membership restore, explicit record/file/feed/replay scope and transaction denial tests passed in disposable DB. Not actual authenticated API, object-level policy or offline isolation. |
| ENG-10.2 | VERIFIED — isolated authenticated HTTP rehearsal (PR #17) | Request-derived verified principal and explicit intended account/workspace, reused routes, no legacy/admin bypass; Fastify injection and real scoped DB tests passed in PR #17. No real credential provider or route activation. |
| ENG-12.1 | IN PROGRESS — isolated browser partition/session integrated (PR #18); tab coordination/restart integrated (PR #19); scoped draft rehearsal integrated (PR #20); source/preview and mode observation integrated (PR #21); deletion revision fence and storage fault recovery integrated (PR #25); local store boundaries/feed atomicity integrated (PR #26); incoming structural validation integrated (PR #27); bounded attachment transfer/recovery integrated (PR #28); operation-local attachment reuse integrated (PR #29); actual local editor journal/geometry closure wave in review | Scoped offline store/transport/session lifetime; preserve pending edits, deny cross-account access and replay, test account/server/workspace switch, multi-tab, quota and restart. Native implementation remains separate. |
| ENG-11.1 | OPEN | File interface only for real needs; existing PostgreSQL blobs remain until approved alternative proven. |
| ENG-14.1 | IN PROGRESS — local config/runtime integrated; isolated container start/portability pending | Validate configuration and verify same OCI image across environments; actual container start and rollback pending. |
| ENG-19.1 | IN PROGRESS — synthetic identity/membership restore verified (PR #15); owner recovery remains open | Isolated backup/restore across hosts, owner recovery drill and explicit recovery targets. |

Dependencies: PR #6–#29 are integrated and verified (PR #11 retry passed unchanged; PR #12 corrected syntax). Review research and implement ENG-10.2/12.1 only after owner direction; security gates precede remote access and provider installation. ENG-03/04/05/06 may run independently only when file ownership and tests do not conflict. Performance claims require comparable before/after traces; P0-04/05 resumed by owner 2026-12-10; P1–P4 product work remains paused. See P0-CLOSURE.md. ENG-07/08/09/10/11/12/13/14/17/19 require security/data review, and live changes require separate approval. No big-bang monorepo, no new providers or microservices by default.

## Coverage of legacy packages
Every legacy ID is indexed in at least one of these two tracks. P4-04 is explicitly owned by cross-product usability research; ENG-22 supports documentation and test harness but does not replace the user study. The master release gates remain canonical. Expand ENG child IDs only when a scoped task has acceptance, dependencies and tests; never replace historical status or acceptance by the epic summary.

PR #30 actual P0-04/05 integrated; wave 2 review covers ENG-12 draft writer/recovery and ENG-13 performance evidence plus Android build gate. Check original P0 acceptance in master and P0-CLOSURE. No completed epic claim.

PR #31 integrated after Linux/Windows/Android APK CI; P0 wave 3 review includes ENG-12 legacy local concurrency fence and ENG-13 measured structural comparison optimization. No full epic acceptance.

PR #32 integrated after all three jobs; wave 4 review extends ENG-12 and P0-07 native storage boundaries and parity. Native activation/identity/binary/draft and device gates remain open.

PR #33 integrated after actual emulator test; wave 5 review extends ENG-12/P0-04/07/08 draft persistence and lifecycle fences, with bridge/trusted identity/binary/device/owner recovery gates still open.

PR #34 integrated after native emulator two tests; wave 6 review extends ENG-12/P0-07 with isolated binary cache. Attachment reference externalization/streaming, trusted bridge, backup/restore and physical device remain open.

PR #35 integrated after three native emulator tests; wave 7 review extends ENG-12/P0-03/04/07 native attachment reference representation and failure recovery. No trusted bridge or production activation.
