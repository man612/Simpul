# Target architecture, data integrity and offline deployment

## Current vs target
The default owner deployment remains the legacy whole-workspace path: `server/postgres-workspace.mjs` uses one JSONB row and `/api/workspace` reads/writes the array; `src/store.js` and `src/workspace.js` maintain the IndexedDB snapshot and optimistic conflicts. P0-01–03 are integrated at `daead40a` and tested on isolated PostgreSQL/Chromium. The staged per-record implementation lives in `server/record-sync*.mjs` and `src/record-sync/`, with a durable outbox, versioned records, bounded change feed, separate PostgreSQL bytea blobs/thumbnails and reversible operator cutover. See [the precise verified contract](decisions/P0-03-record-sync-storage.md). Normal deployment selects the server mode; it does not auto-activate the new schema. Production transition is not verified or authorized. Preserve both paths and the conflict/rollback semantics; do not equate per-record JSONB storage with the future relational domain model. Profile before attributing lag to storage.

Target PostgreSQL relational core + flexible JSONB specs per record; local per-record IndexedDB web / SQLite Android (adapter, not replacing PostgreSQL); incremental sync; binary storage separated. Keep server API behind Fastify, no direct database credentials in client. Single user initially, designed to extend safely. Avoid big-bang rewrite.

## Domain shape (proposal, finalize via ADR and tests)
locations, buildings/sites, floors, rooms; projects and project_locations (many-to-many where needed), work_orders/tasks; installation_points with stable code + mount/geometry; device_types with version/source/schema and templates; assets with serial/lifecycle and install/replacement history; ports and passive pass-through mapping; cables + terminations (explicit port IDs, end identity, medium, route, lengths); route_segments/tray/shaft; tests, measurements, corrective_actions, maintenance_events; materials, inventory movements, estimates/expenses; calculation_runs with inputs/units/assumptions/formula version; documents, attachments, plan_revisions, geometry entities; notes/references/templates; change_log, sync_operations and tombstones. Entity IDs stable UUID where compatible, legacy IDs retained. FK/unique/check constraints for actual invariants (e.g. no multiple exclusive terminations; allow supported multi-drop). Index by location/project/parent/system/code and cursor. JSONB for heterogeneous specifications and extensibility, not entire workspace. Explicit data schema version and provenance. UTC time storage, local display. Unknown != zero != NA. No invented data during migration.

## Migration gate
1. Inventory actual schema/data and existing IDs/relations/unknown fields; synthetic fixtures with every kind and malformed/orphan/duplicate/legacy cases. Record baseline counts/hashes per kind, attachments byte hashes, links and revision. Production backup stays local, tested restore on separate DB/volume; never expose actual customer data to cloud.
2. Add additive schema/version migrations with idempotence and transaction boundaries. Preserve original snapshot/read compatibility, legacy IDs/metadata, explicit mappings. Unresolved location identity flagged for review, never auto-merge by name; no implicit device dedupe. Record discrepancy report; don't drop old schema.
3. Import validated batches, migrate binary data with checksum verification and stable attachment links; verify counts, IDs, relation mapping, history and roundtrip. Dry-run and isolated tests first.
4. Dual-read/compatibility where needed with defined authority and rollback; avoid unsafe independent dual writes. Test reconnect, conflicts, interrupted migration, rerun, restore. Owner approval before real data migration or cleanup. Document recovery commands and backup location without secrets. No destructive cleanup until verified/approved.

## Sync protocol goals
Local-first write transaction includes record changes + durable outbox operation ID; UI reads local store. Optimistic version per entity or aggregate transaction; server validates, idempotently applies, returns canonical change + cursor. Pull deltas since cursor, scoped project offline packs, pagination and deletion tombstones, retry/backoff, reconnect, progress, persisted draft distinct from committed record. Preserve current three-way merge semantics for disjoint changes; surface same-field edits/deletion conflicts, allow field-specific resolution with history. No last-write-wins on important data without policy. Multi-record operations (cable+ports, asset replacement) atomic. Handle duplicate replay, out-of-order, expired cursor/full resync, crash mid-upload, concurrent writes, app restart, quota errors. Never show synced when only locally saved. Bound background CPU and transfer, profile. Avoid serializing all binary attachments during ordinary changes.

## Files
Store original binaries separately (local filesystem/IndexedDB blobs, server managed storage with metadata, checksum, MIME, size, permissions); thumbnails generated and loaded on demand; resumable or retryable uploads, cleanup policy for orphan files, backup includes metadata+files. Validate file type/size and parser limits; malicious PDF/DXF/GLB/IFC, external URIs, path traversal, decompression/memory limits; don't trust file extensions or external URLs. Keep original and annotation versions. No blanket increase of bodyLimit to hide architecture issue.

## Platform / security
Current Start-Simpul.ps1 publishes only 127.0.0.1:4290 on Windows; Capacitor webDir dist and relative API do not prove Android connectivity. Phone localhost is phone, not PC. Target configurable trusted endpoint, HTTPS and secure auth/token storage when remote; offline independent of host. Preserve local Podman network/volume. Do not publish API as-is. Authentication, authorization per location/project, least privilege, TLS, backup/restore, audit trail, secure storage (no credentials in plain notes), privacy for client denah/CCTV/EXIF, file validation, input schema and rate/resource bounds. Threat model before multiuser/public deployment. OWASP MASVS/ASVS as checklist, not certification. Explicit owner approval for exposure or destructive changes.

## Code boundaries
app navigation/providers; design-system tokens/components/motion/a11y (existing src/mobile preserved); features home/projects/locations/assets/records/inspections/maintenance/library/reports/tools; engineering plan2d/scene3d/topology/cabling/rack/wiring/calculators/measurements pure logic; data repositories/migrations/local-db/sync/validation; platform camera/files/scanner/haptics. Incrementally split context-ui, visual-workspace, visual-3d, form-logic. No refactor solely to move files. Keep domain validation in server and client shared rules where possible. Pure calculations tested without React; use typed contracts or gradual TypeScript/JSDoc. Avoid premature state framework rewrite; profile and isolate subscriptions.


For source layout, provider-independent boundaries and executable quality rules, see [software engineering standards](SOFTWARE-ENGINEERING.md). This architecture document remains canonical for data semantics, migration, sync and platform constraints.

### Local runtime boundary

Direct server configuration requires an explicit PostgreSQL URI and defaults to loopback; container bind is explicitly wildcard for the existing loopback host mapping. Runtime owns HTTP/pool shutdown. This reduces accidental direct exposure, not an authentication guarantee. Current single-user local authority, unchanged relative API and DB schema. See [ENG-17 threat model](decisions/ENG-17-local-security-threat-model.md) for release blockers and proposed identity boundary; no remote or multiuser mode is authorized.

### Proposed identity portability and read consistency

The experimental principal contract is not exposed over HTTP. Provider-specific verification is injected; pre-linked exact issuer/subject resolves internal userId only. Real credential verification, persisted mapping uniqueness, workspace permissions and account isolation remain release gates. See [ENG-09 identity portability](decisions/ENG-09-identity-portability.md). Record item/feed reads use one PostgreSQL repeatable-read snapshot in review, like existing snapshot; consistent in-flight reads can reflect an older authority snapshot and must not be confused with instantaneous revocation. No new schema, data migration or remote access.

### Candidate membership persistence (rehearsal only)

[ENG-10 workspace access](decisions/ENG-10-workspace-access.md) defines additive candidate internal user/external identity/membership tables, read-only adapters and coarse workspace policy. The installer is invoked only by disposable DB tests. The existing local repository and HTTP API are NOT scoped per authenticated principal or workspace; membership decisions alone cannot isolate data. Do not expose remote or multiuser mode until authenticated composition, explicit scope in every repository method, project/object/file authorization, offline partition, TLS and recovery gates pass. No live schema migration approved.

### Scoped repository rehearsal

The existing local facade remains local-only. An unmounted candidate record repository uses explicit non-local workspace context and a trusted principal; membership and actual queries use that exact scope. Reads use one snapshot; writes hold user/membership share locks before workspace/state locks. This is coarse workspace permission checking only. Legacy local migration planner remains local-only, no scoped provisioning. Actual HTTP auth, identity/session revocation, project/object/file-level policy beyond workspace, offline partition, least-privilege DB role/RLS and owner approval remain gates. See ENG-10 follow-on decision.

### P0-04 local editor journal (review)
Separate same-origin local-only IndexedDB journal with per-editor revision CAS, base record and draft payload. Not a committed record, account partition, server backup or native SQLite implementation. See P0-CLOSURE and STATUS for failure/retention/physical gates.

### P0-03 legacy write fence (review)
The existing kv store gains a separate opaque workspace-write-token; atomic snapshot/token reads and conditional readwrite commits prevent stale current-version tabs from overwriting unsent local data. Missing token handles pre-existing snapshots. No DB version change; rollback resume fences old handles. Stale tab stops local writes/retries, preserves draft and requires explicit reload/recovery; old JS clients must be closed/reloaded. Remote requests already in flight remain subject to server revision CAS and later reconciliation. Not per-record activation, account partition or native SQLite. See STATUS and P0-CLOSURE for proof and limits.

### P0-07 native SQLite core rehearsal (review)
Versioned shared SQL and per-scope snapshot/token/delta commit, with existing record edit/replication rules reused by JS core. Unmounted package-private Android SQLiteDatabase driver, no bridge. See [P0-07 decision](decisions/P0-07-native-sqlite-core.md) for rehearsal limits and activation gates.

### P0-04/07/08 native draft/lifetime rehearsal (review)
V2 isolated SQL table for drafts, additive v1 upgrade, independent per-draft CAS and shared revision rules; lifecycle wrapper guards calls/results and waits for started transactions on close. No bridge, native activation, login, credentials, binary cache or actual migration. See P0-07 decision and STATUS.

### P0-07 native binary cache rehearsal (review)
Additive v3 scope/hash chunk tables, transactional checksum-verified cache repair, 64 KiB BLOB rows and existing 25 MiB per-file cap. Unmounted JS/native adapter; no authoritative attachment reference migration, aggregate memory/retention guarantee or trusted bridge. See STATUS and P0-07 decision.

### P0-03/04/07 native attachment references (review)
Internal packed row tags keep large canonical data URLs as exact prefix + scoped SHA-256 reference; hydration verified, file-first CAS publication, no deletion or eviction. Old inline rows readable, new tags incompatible with old reader. Required local-only blobs must survive backup/restore; no actual bridge or active storage change.

### P0-07/08 native gateway rehearsal (review)
Package-private gateway owns one pre-bound database, accepts fixed record/draft operations with strict shape and experimental byte/row limits, no scope selection or raw SQL, closes permanently. No registered Capacitor plugin or trusted authentication. See P0-07 decision for remaining activation gates.

### P0-07/08 bounded native binary transfer (review)
One scoped native transfer handle at a time per instance, temporary app-cache staging, exact chunks, verified transactional publication; read staging verified before exposure. No bridge registration or production storage cutover. See P0-07 decision.

### P0-07/08 native session composition (review)
One pre-bound metadata/file session, fixed command protocol, bounded canonical binary messages, revocation and response delivery fence, one active operation without command queue. Native lifetime ID is not authentication. Actual WebView delivery, trusted bootstrap, background scheduling and activation remain gated.

### P0-06/07/08 native background worker (review)
One owned native session, dedicated bounded executor, one admitted command, reserved close slot, explicit busy/closed rejection, revoke before cleanup. No registered plugin, trusted identity or active storage cutover. See STATUS and P0-07 decision.

### P0-03/07/08 native session ownership (review)
Native-only owner validates trusted resolver grant against deployment, internal user, workspace, role and monotonic expiry; one worker per owner and no replacement until close succeeds. Resolver is not a credential verifier implementation; no actual plugin or active store cutover. See P0-07 decision.

### P0-03/07/08 online native grant (review)
Optional authenticated rehearsal endpoint derives internal identity and membership from verified bearer and PostgreSQL, returns bounded TTL. Native HTTPS resolver derives conservative monotonic deadline from request start. No public runtime exposure, provider, persistent credentials or plugin. See STATUS.

### P0-03/07/08 Capacitor transport rehearsal (review)
Explicit instance-bound plugin, fixed native owner/session, bounded envelope and pending delivery, main-thread recheck. Only instrumentation registers it; no normal registration or store cutover. See STATUS.

Wave 15 lifecycle repair: debug-only non-exported Activity with one-shot native instance registration during bridge creation; normal MainActivity unchanged. Generated JS proxy exercised by instrumentation. No release activation.

### P0-03/06/07/08 bounded shared staging (review)
One cooperative app-wide private no-backup transfer slot and stable exclusive file lock; recover exact abandoned uncommitted part on next acquisition, deny overlap; no legacy/cache scans or durable deletion. 25 MiB slot, not total RAM/disk quota. See STATUS.

### P0-03/04/07/08 JS transport rehearsal (review)
Wave 17 (P0-03/04/06/07/08): unmounted standalone Capacitor SQLite JS driver covers snapshot, record CAS, draft CAS, bounded binary upload/download, exact envelopes, 1 MiB/1024-row metadata caps, 64 KiB chunks, 25 MiB file cap and SHA-256 at both ends. One admitted logical driver operation; no retry or queue. Fixed native session ID, required owner AbortSignal, pagehide and explicit close invalidate JS handle; abort rejects pending result even if plugin never settles. 30-second per-command timeout is a conservative rehearsal fail-closed policy, not production SLA or native cancellation. Malformed/unknown replies invalidate, known transfer error attempts one abort; native owner still must revoke/drain/cleanup separately. Existing high-level session also checks driver signal before/after operations and invalidates before JS drain. An already-started commit may persist in its original scope. No new auth, release registration, schema, dependency, owner migration or active-store changes.

### P0-02/03/04/07/08 native recovery candidate (review)
Wave 18 (P0-02/03/04/06/07/08) review: unmounted native whole-database recovery candidate. Trusted maintenance caller supplies idle, non-default-corruption-handler SQLite connection and private canonical root, exact expected scope set. VACUUM INTO creates new private slot including committed WAL; reject unsupported schema/engine or active transaction; no raw active DB copy or destructive fallback. Audit read-only v3 table allowlist, integrity and foreign-key checks, exact scope set, bounded packed rows and draft metadata, scoped attachment references, ordered chunks, SHA-256 and orphan chunks. Explicit 256 MiB candidate/source preflight, 100,000 audited rows and 64 packed-node depth are rehearsal limits, not total disk/RAM/CPU budgets. Stream file checksum/copy in 64 KiB chunks, fsync file, no overwrite, verify before and after audit, immutable in-memory trusted seal. Restore only to a different newly allocated private file, validate again before returning candidate. No active pointer switch, native owner integration, durable manifest, encryption, external import/export, automatic retention or production migration; directory fsync/power-loss publication and total quota not established. Source must be quiesced by future trusted maintenance owner; no concurrent-writer exclusivity guarantee from this helper. No deletion of source or previous backups; failed slot cleanup targets only known candidate and sidecar names, never scans unrelated files.
