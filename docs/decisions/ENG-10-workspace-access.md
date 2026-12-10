# ENG-10.1 — identity persistence and workspace access rehearsal

Date 2026-12-10; base main deadc109. Draft, not an authenticated deployment. Depends on ENG-09 and ENG-17. No production schema installation, account creation, real identity linking, provider selection or public exposure.

## Scope and decisions

Existing Fastify routes and legacy/staged repositories use local workspace identity, not a trusted principal or explicit caller workspace. An authorization check followed by a call to an unscoped repository is unsafe: the checked ID may not be the ID actually queried. Record IDs, file hashes, operation IDs and cursors are not credentials. Whole-workspace permissions are deliberately coarse; future project/location/object sharing must be designed separately. Do not mount current identity resolver or access policy into a route and call it complete.

Candidate rehearsal tables:
- simpul_user: stable internal ID, active defaults false.
- simpul_external_identity: exact issuer + subject primary key (C collation, bounded byte lengths), FK to internal user, active defaults false. Multiple pre-linked provider identities can reference one internal user. Duplicate external identity cannot map to two accounts. No email-based identity and no credentials/passwords stored.
- simpul_workspace_membership: unique workspace/user pair, FK to actual workspace and user, role constraint, active defaults false. No automatic assignment to existing local data. No destructive cascading deletes. Indexes for referencing user lookups.

Schema installation is explicit only in disposable test:sync-db; no runtime import, migration CLI or startup invocation. CREATE TABLE IF NOT EXISTS is a rehearsal convenience, not a complete schema-version or drift validation system. Future migration must check existing schema, approve owner mapping, backup/restore and rollback; do not invoke this on owner database. Bounds are provisional compatibility constraints to validate with chosen provider. C collation applies to opaque identity keys; no case folding/normalization. No password hash/token storage or linking operation.

## Provisional capability matrix

| Membership | Read workspace | Write workspace records | Manage members / delete workspace |
|---|---|---|---|
| Active owner | Allow | Allow | Deny (not implemented) |
| Active editor | Allow | Allow | Deny |
| Active viewer | Allow | Deny | Deny |
| Missing, inactive, disabled user, unknown role | Deny | Deny | Deny |

No explicit owner selection of production roles yet. This matrix is an engineering rehearsal, not final product RBAC (role-based access control). Read means whole workspace including its records under future scoped data path. Write refers to record mutations, not workspace/identity administration. Future object/project rules can further restrict these coarse permissions. Unknown actions denied. Trusted internal principal comes from actual verified credential adapter; never accept request body as principal. Read-only adapter performs exact lookup of user/link or membership plus user status. No client-supplied role and no caching of positive membership decisions. Missing or invalid inputs deny; DB failure fails closed. HTTP translation must conceal account/resource existence as appropriate and redact underlying exceptions. Not wired to HTTP.

## Mandatory next boundaries

1. Review identity linking/provisioning and scoped membership administration with owner, uniqueness, proof, audit, revocation and anti-lockout rules. Use real cryptographic verifier, no fake local admin or auto-link.
2. Pass explicit trusted workspace scope through all repository operations, including legacy whole-workspace read/write if remotely supported, records, tombstones, feed, replay, upload/download/thumbnail, cutover and rollback. Match every object to its workspace. Do not allow file hash alone to authorize downloads. Deny unknown or missing scope. Existing hardcoded local mode remains separate and local-only. Test two workspaces with overlapping IDs, hashes, operation IDs and cursors; both read and mutation denial, and no cross-scope metadata leaks. Separate admin/operator migration actions from ordinary user actions.
3. Ensure authorization and data access share a reviewed transaction/revocation policy; a check followed by delayed unrelated transaction can race membership revocation. Define what in-flight request may finish; re-check for sensitive writes and do not promise immediate revocation from an earlier snapshot. No external network call inside DB transaction. Consider PostgreSQL RLS as defense in depth only with constrained non-owner roles and tested session/pool context, not a substitute for service policy. Table owners/superusers can bypass RLS.
4. Partition IndexedDB/native SQLite, outbox, blob and service worker cache by internal account and workspace where sensitive data is cached; handle logout, switch, offline expiry, revoked account and pending edits without silent loss. TLS, credential storage, request limits and audit required.
5. Run actual provider verification, scoped API denial, real DB concurrency, restore, physical Android and local Podman tests; owner approve rollout and migration. No remote release until all applicable gates pass.

## Evidence planned and observed

Five policy/adapter groups cover 50 role/action/status cases, missing/malformed input, scoped membership and spoofed role, revoke/outage, parameter binding. Actual committed functions/tests passed isolated JS harness; native Node/strict type check and full CI pending. Existing disposable DB harness seeds two synthetic workspace rows, five users, seven links and six memberships, tests primary/FK/role constraints, case, two provider mappings, denial and restore. This is policy lookup and persistence testing, NOT actual tenant data isolation or authentication. Production schema, real backup and owner data untouched.

References: [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [OWASP API1 BOLA](https://api-security.owasp.org/editions/2023/en/0xa1-broken-object-level-authorization/), [PostgreSQL 17 constraints](https://www.postgresql.org/docs/17/ddl-constraints.html), [collation](https://www.postgresql.org/docs/17/collation.html), [row security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html).

## Follow-on scoped repository rehearsal — 2026-12-10

PR #15 verified constraints and pg_dump/pg_restore of synthetic identity/membership tables. New review parameterizes the existing record-sync storage helpers and reuses composite workspace/record, workspace/hash and workspace/operation keys already in schema. Local facade retains previous behavior; new rehearsal-only factory requires non-local workspace and trusted server principal, exposes mode/snapshot/item/feed/apply/upload/file only, no stage/activate/rollback. No HTTP routes or migration/provisioning. Whole-workspace file access includes uploaded blobs within the authorized workspace; project/object association and orphan lifecycle remain open. Scoped read authorization and data share a repeatable-read read-only transaction; scoped mutation is read-committed with FOR SHARE OF m,u before workspace/state locks. Competing account/membership updates must wait for the write, then next request rechecks membership. In-flight reads and thumbnail computation may finish from previously authorized bytes; no immediate session/link revocation guarantee. No positive permission cache; no external network/decoding inside write transaction. Future admin lock ordering, deadlock/timeout handling, real credential checks and offline segregation required. Read-only thumbnail does not populate persistent cache (deliberate tradeoff). Legacy file cache remains unchanged. Tests in restored synthetic DB cover overlapping IDs and source hashes distinct by scope, replay, file hashes, cross-scope reference denial, independent upload, tombstone, viewer denial, row locks and next-request revocation. Full actual PG/CI pending. Three contract groups passed isolated JS with fake client and stubbed operationInput for denied write. Do not mount in production until gate.
