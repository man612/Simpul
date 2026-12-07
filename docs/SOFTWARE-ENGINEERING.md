# Software engineering standards

2026-12-07 — owner-prioritized maintenance. This is an incremental target, not a claim of full implementation. Data/sync/migration semantics remain in ARCHITECTURE and decision records. Product design/field engineering remain in their specifications.

## Architecture decision and dependency direction

Keep one deployable Fastify backend, React/Vite app, Capacitor/PWA, PostgreSQL 17, Drizzle and Podman CLI. Adopt a modular monolith: independently understandable modules in one deployment. Do not introduce microservices, Kubernetes, Rust rewrite, new database engine, separate npm workspaces or another state framework solely for cleanliness. Extract a package only if reuse, different runtime, ownership or release needs justify it. npm workspaces can support multiple local packages, but introduce resolution/build/release obligations; first enforce boundaries in the present repository.

Current/near-term layout:

    src/                    browser and Capacitor presentation/application
      app/                  composition, navigation, top-level wiring
      features/             feature-specific screens and state
      domain/               pure numeric/geometry rules (no UI or infrastructure imports)
      mobile/               existing Langkah primitives and interaction
      record-sync/          browser adapter, IndexedDB, transport and session
      native/               device/platform integration
    shared/contracts/       runtime-neutral data identities and wire rules
    server/                 Fastify composition, API, PostgreSQL adapters
      migration/            server-side migration planning/reconstruction
    scripts/                operator commands and generated-asset tools
    tests/                  isolated tests, fixture and runner code
      browser-regressions/  active browser regression scripts
      manual/               explicitly selected historical browser/asset diagnostics
    docs/                   canonical specs, decisions and two roadmap tracks

Direction: src and server may depend on shared, never on each other's implementation. Shared has no runtime/vendor/UI dependencies and only imports other shared modules. Scripts and tests may exercise runtime modules; production runtime must never import scripts/tests. Server-only secrets/credentials never in browser bundle. New dependencies must have explicit role, owner and failure semantics. The initial architecture test enforces these direct literal import boundaries with the existing TypeScript parser, including named import/re-export, literal dynamic import and require. The extended gate resolves relative literal references using explicit server/shared ESM paths and Vite's extension/index lookup for client code; reports strongly connected local groups (including lazy imports); and prevents src/domain from importing UI, infrastructure or packages. It does not resolve all package exports, aliases, computed imports or prove security. Existing cycle groups are diagnostic until audited, not automatically forbidden. No exemptions without a documented reason, expiry and replacement plan. The single legacy IFC asset exception is exact to src/ifc-import.js and its web-ifc.wasm?url import: Vite emits an asset URL, not a server module. Remove it when a synthetic IFC fixture proves equivalent package-export resolution (ENG-24.2); it does not allow general node_modules traversal.

Within each runtime: separate presentation, orchestration, pure domain rules, and infrastructure when there is real coupling. Pure means inputs/outputs with no hidden DOM, DB, clock or network dependency. Keep React state close to the feature; derive values instead of storing redundant copies. Extract hooks for reusable stateful logic, not simply to hide a giant component. Don't create interfaces for every trivial function. Composition root selects concrete adapters. Prefer stable feature APIs and named exports; avoid cyclic barrels and dumping grounds called utils/common.

## File and coding conventions
- Use meaningful names by responsibility, PascalCase components, camelCase functions/values, consistent existing filename convention inside a module. Keep source and generated assets distinct. No hand-minified code or multiple unrelated features on one line; no arbitrary line-count mandate. Long files should have one coherent purpose and explicit boundaries. Preserve generated scene meshes and third-party/Langkah notices; do not manually format generated geometry.
- EditorConfig defines UTF-8, LF, final newline and two-space indentation for new/edited source. Preserve generated/vendored files; no mass-format. Existing formatted frontend convention uses readable JSX, one statement per line, grouped imports; existing server files use single quotes and semicolons. Choose formatter/lint in ENG-02.1 with explicit exclusions for generated/third-party files, not a whole-codebase churn diff. Formatting-only commits must not change behavior. Prefer ESLint checks for correctness/hooks and Prettier for formatting if compatible; do not claim installed until lockfile and tests prove it.
- JS/JSX and TS/TSX coexist. No mass extension migration. `npm run typecheck:contracts` uses `tsconfig.contracts.json` (strict, allowJs/checkJs, noEmit, NodeNext) for shared contracts and calculator/numeric modules; included in npm test. Do not claim whole-project type safety. JSDoc does not replace runtime checks. Begin with typed contract modules, JSDoc/checkJs or strict TS in small scopes; runtime validation at HTTP/storage/import boundaries remains mandatory because types are erased. Explicit null/unknown/NA, stable IDs, units, provenance. Keep UI labels/icons out of domain identity. Do not infer data from names.
- Async operations: one owner for retries/cancellation; cleanup effects, timers, subscriptions, WebGL resources; preserve pending writes across restart; handle loading/empty/error/offline/conflict. Never blanket catch-and-ignore an error affecting durability or security. Do not duplicate formulas or design system.
- Dependency changes: justify need, compatibility with Node/Vite/Capacitor, lockfile and license; audit vulnerabilities and transitive package changes. No new npm dependencies for the first architecture gate.

## Provider portability
Use ports/adapters only where environment changes (auth, data access, storage, native devices, deployment). A port describes semantics including success/error, authorization, timeouts/retry/idempotency and capabilities, not just method names. Prove with contract tests and a second implementation only when useful. No speculative install/config/account creation.

Authentication: Simpul owns stable internal user IDs and workspace membership. Proposed external identity table unique on issuer and subject, linked to internal user ID. Provider-specific client and server SDK stay inside adapters; never identify or authorize from email alone, client-supplied user ID, or unverified token. Server verifies issuer/audience/signature/expiry, handles revocation/session semantics and enforces permissions. Prefer proven OAuth/OIDC libraries and PKCE; no custom cryptography. Web/native redirect, secure storage, offline session expiry and logout/account-switch cache isolation require separate tests. Provider switching may need rebuild, reauthentication, password reset, MFA re-enrollment. Explicit verified account linking and collision review; no auto-link by email.

Database: PostgreSQL remains authoritative. Move provider/host via validated config, standard migrations, pg_dump/pg_restore rehearsal; test versions/extensions/roles/permissions, TLS/pooling, counts, links, hashes, files and rollback. Do not use another database merely to make switching look easy. Keep record/relational schema distinctions and owner approval gate. Separate browser IndexedDB/native SQLite from server DB. Current staged per-record sync is not yet the final relational model or proof of native offline.

File storage: current verified staged file blobs are PostgreSQL bytea; preserve original bytes/hash, metadata and reference identity. Introduce local filesystem or S3-compatible adapter only with explicit capability/atomicity/backup/ACL/error contract. S3-compatible APIs differ, particularly permissions, multipart, metadata and lifecycle; test the selected operations. No migration without original/thumbnail parity and rollback.

Deployment: environment configuration for changing hosts/credentials, server-only validated secrets, same OCI image across Podman/VPS/container platforms when compatible. No hardcoded provider URLs in domain. Distinguish build-time Vite public variables from server secrets. Plan health/readiness, shutdown, migration step, TLS reverse proxy, DB and file backup, logging/redaction and rollback. Do not expose local unauthenticated API. Reproducible builds and backup restore must be proven.

## Required quality gates
Every scoped change: read actual HEAD/docs, state task ID and non-goals; inspect diff, build and run relevant npm tests on synthetic data; review actual CI SHA. Unit/contract tests for pure rules, Fastify injection where appropriate, real PostgreSQL/Chromium integration for data paths, browser regressions for UI, and separate physical Android testing. Record skips/limitations. No weakening asserts, hiding failures or lowering budget to claim success. Architecture test part of npm test; add resolved graph/cycles and scoped lint/type checks as evidence permits. Use original P0-01 profiles for comparable performance; new measurements needed after refactors. Preserve all old release gates. Physical 60/120Hz remains unverified.

Keep AGENTS and STATUS/ROADMAP/HANDOFF current. One canonical execution status, no duplicated status across planning epics. Changes small, reversible, no merge of untested head, no production migration or data deletion without approval. Protect secrets/client data from Git, CI and generated logs. Review required-status branch policy with owner rather than silently altering settings. When asked to implement directly, do the work using available repository tools; do not delegate to Codex by default.
