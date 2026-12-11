# P0-07 native SQLite record core — isolated candidate

Status: review, not mounted. P0-03/07/08. PostgreSQL remains authoritative on server; current client IndexedDB remains active on web and Android. No owner migration or provider choice.

## Alternatives
- Capacitor community SQLite package: mature bridge and optional features, but additional dependency/release/license/encryption/migration decisions; do not adopt blindly.
- Android platform SQLiteDatabase: built-in transaction engine, minimal fixed native surface, no added package. Chosen for Android-only rehearsal. Does not itself supply encryption, account authorization, backup, sync or storage policy.
- Whole snapshot replacement: simple but repeats large payloads and stale writes. Candidate reads a consistent snapshot then commits changed rows plus scope token atomically; still materializes all metadata, so bounded incremental query/commit design remains a performance gate.

## Contract
SQL asset is versioned and shared by Java and Node test driver. Scope is the canonical stable deployment/account/workspace tuple, not a secret. Every query is parameterized and scoped; commit requires token equality and never retries arbitrary callbacks. Read/commit are separate transactions, CAS detects intervening changes. Logical records and state reuse existing synchronization rules; no separate implementation of conflict/replay. Explicit tagged JSON supports undefined sentinel; unsupported values and 256 KiB encoded rows fail before commit. This bound is intentionally rehearsal-only; real application can have much larger records/outboxes. Files, drafts, bridge session lifetime, secure storage, schema upgrade, backup, retention and migration are not implemented for this adapter.

## Evidence and release gates
Node SQLite actual file tests and real IndexedDB comparison run locally and in browser CI; Android instrumentation tests actual Java class on disposable emulator when exact-head CI passes. Different SQLite engine versions and synthetic scenarios are not full parity, physical durability or performance proof. No auto switch on Android. Before any registration/activation require trusted deployment bootstrap, native scoped handle/session denial, secure tokens and TLS, bounded row/file handling, draft parity, explicit owner-approved migration/backup/restore and physical Android tests. Keep native rehearsal DB separate; never reset existing user stores. See STATUS and P0-CLOSURE for verification and blockers.

## Wave 5 — draft table and lifetime
PR #33 actual Android emulator test passed, integrated in main. V2 rehearsal adds independent draft_rows table without rewriting records; v1 SQL retained, migration transactional. Shared revision rules and per-key opaque payload CAS preserve deleted-marker semantics, independent record tokens and account isolation. Lifecycle wrapper denies old results and blocks subsequent operations after close; a started commit may finish in its original scope. These are unmounted components, not trusted session establishment or native bridge. 256 KiB row ceiling remains rehearsal-only, no native file cache. See STATUS for evidence, test limitations and remaining gates.

## Wave 6 — binary cache
PR #34 native draft migration and isolation tests passed on Android emulator. V3 additive rehearsal schema introduces scoped binary metadata/chunks, 64 KiB per chunk and existing 25 MiB per file. Verified SHA-256 reads/writes and all-or-nothing repairs, independent record/draft tokens. No arbitrary file path or SQL bridge; current record/draft rows still use existing payload representation, whole-file arrays and rehearsal row limit remain. File cache is not authoritative storage or backup. Actual Android third test and full CI required. Externalization/streaming, aggregate limits, retention and trusted bridge remain future gates.

## Wave 7 — internal attachment references
Large canonical embedded data URLs become packed tags containing exact prefix and scoped binary hash, while old inline rows remain readable. Commit verified files before publishing record/draft CAS; failure can leave orphan bytes. Required local-only referenced files are not evictable cache; backup/restore and GC must account for every reference. New tags are not backward-readable by old JS, and whole-file/whole-snapshot materialization remains. No schema, bridge or user-store migration. See STATUS for limitations and CI requirements.

Wave 7 review repair: validate the full packed tree before hydrating any reference; ordinary decoder still refuses reference tags. Added late-invalid and concurrent publication regression. No cross-transaction atomicity, eviction, downgrade or activation claim. Initial CI failed format only; new exact head must pass.

### Wave 8 — recovery rehearsal
Test-only consistent whole-database staging copy (VACUUM INTO), read-only audit of packed refs and scoped chunks, strict expected fixture scope set, independent replay test. No production import/export, native activation, encryption or user backup claim. See STATUS for evidence and limits.

### Wave 9 — native gateway rehearsal
Use a package-private, fixed-scope, owned handle and four strictly shaped metadata commands. 1 MiB serialized UTF-8 / 1024 rows are rehearsal caps, not full memory guarantees. No SQL/path/scope or binary commands; synchronized close cannot be reopened. Not a registered Capacitor plugin or authorization, and no proof of response fencing after an already-started operation. Trusted session composition, origin/navigation security, background bounded executor, sanitized bridge error contract, streaming, actual device measurement, owner recovery approval remain required. See STATUS.

### Wave 10 — bounded native binary transfer
Staging on private app-cache disk trades extra I/O/storage for bounded explicit chunk buffers and no open SQL transaction across transport calls. Verified publication in one scoped transaction; verified staging before download handle; no raw path, caller scope or registered plugin. One active transfer per instance, no global quota, cache eviction/process-death cleanup or native recovery proof. Retain existing whole-buffer paths, 25 MiB limit, current active store. Measure disk, journal and RAM on target devices before activation. See STATUS.

### Wave 11 — native lifetime composition
Compose the already scoped database, metadata gateway and file transfer behind one native lifetime; deny busy and revoked commands, serialize delivery with revocation, sanitize errors, drain before cleanup. Canonical bounded Base64 for chunks, not an end-to-end RAM guarantee. No authentication, executor, registration or actual WebView delivery yet; future trusted composition must enforce them and fence delayed JS results. See STATUS.

### Wave 12 — bounded background scheduling
Dedicated one-thread executor, one admitted command, reserved cleanup slot and no caller-runs or unbounded queue. Revoke and drain before closure; cleanup failure stays closed and requires native owner recovery. This is not global session ownership, trusted authentication, WebView delivery or performance proof. See STATUS.

### Wave 13 — native grant and owner contract
Keep stable internal identity separate from provider identity. Native trusted resolver prerequisite; validate deployment/workspace/active editor or owner/monotonic lease before opening; deny viewer until read-only contract. One owner instance retains worker until successful cleanup; expiry fences commands/results, not committed writes or already delivered data. Experimental 15-minute in-memory horizon, no persisted offline grant, no actual auth or plugin. See STATUS.

### Wave 14 — online native grant transport
Explicit authenticated rehearsal route, existing verified identity expiry and authoritative membership, bounded non-cacheable TTL; native HTTPS-only resolver with strict JSON and monotonic request-start deadline. No signed offline entitlement, provider choice or live credential ownership; no registered plugin or public runtime. See STATUS.

### Wave 15 — actual Capacitor transport rehearsal
Instance-bound PluginCall adapter with fixed session and native main delivery check. Register only in instrumented packaged WebView, verify real JS/native roundtrip with synthetic SQLite and stale/invalid rejection. No normal registration, production JS driver, actual authentication, navigation-generation guarantee or active-store change. See STATUS.

Wave 15 repair: AndroidX requires activity-result registration before STARTED. Use Capacitor 8.6.3 builder.addPluginInstance before bridge creation in separate debug-only Activity rather than dynamically registering in resumed MainActivity. See STATUS.

### Wave 16 — one cooperative shared staging slot
Stable private no-backup lock inode plus process admission, exact uncommitted part cleanup only under exclusive ownership, retain lease on cleanup failure. Deny competing transfers and preserve durable scoped SQLite. 25 MiB max shared staging, not total resource quota. Actual separate JVM force-kill probe, Android boundary suite pending. See STATUS.
