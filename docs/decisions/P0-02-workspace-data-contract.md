# P0-02 workspace data contract and migration rehearsal

Date 2026-12-03. Proposed for review with a verified synthetic rehearsal. The storage and API cutover belongs to P0-03. Physical location and asset attribution continue in P1-03.

## Current inputs

- `workspace` in PostgreSQL stores one row with `id = local`, an integer revision, ordered `data` array in JSONB, and `updated_at`. Fastify's GET serializes the row as `{ id, revision, data, updatedAt }`. PUT replaces the array under an optimistic revision check and rejects duplicate IDs.
- The app exports `{ version: 1, data }`. Its existing import is a merge by ID with the imported record winning on a matching ID. Treat the export as a data snapshot and keep the original byte-for-byte backup for recovery. Use an isolated empty workspace for import verification.
- IndexedDB stores `{ data, base, revision, dirty, conflicts }` under the workspace key. Preserve the whole state separately before any client upgrade. A dirty snapshot and conflicts require reconciliation against the server, including the legacy `base: null` case. The rehearsal accepts a serialized API row or v1 UI export.
- All records carry `id`, `kind`, `name` and may carry `status`, `notes`, `updatedAt`, `attachments`, `checklist` and context IDs. Scope IDs `projectId`, `siteId`, `floorId`, and `roomId` may be absent or denormalized. Existing list order and arbitrary legacy ID strings are part of the round-trip contract.

Source entry points are [model.js](../../src/model.js), [form-logic.js](../../src/form-logic.js), [context-model.js](../../src/context-model.js), [WorkspacePages.jsx](../../src/app/WorkspacePages.jsx), [store.js](../../src/store.js), and [workspace.js](../../src/workspace.js).

## Record inventory

The table lists relationship fields beyond common scope IDs and the first target projection. Additional and inactive fields remain in the legacy payload.

| Kind | Known links or embedded values | Target interpretation |
|---|---|---|
| `location` | address, contact, building type | Physical identity using its existing ID, independent of projects |
| `project` | `locationId` to a location or a legacy site | Project/work order and explicit location assignment |
| `site` | `locationId` to a location or legacy site, `projectId` | Legacy site/building identity with explicit parent when available |
| `floor` | `siteId`, optional `locationId`, `width`, `height`, `level`, `walls`, `cadLines`, `background`, `modelGLB`, `modelName` | Floor with reference geometry and unverified calibration unless supported by evidence |
| `room` | `floorId`, `area`, `bounds` | Room or space with legacy plan coordinates |
| `device` | `locationId`, `recorderId`, `panelId`, `stationId`, `pabxId`, `controllerId`, `x`, `y`, `mountType`, `modelGLB` | Retain composite device first. Derive a point, asset or type only after P1-03 defines attribution and replacement history |
| `cable` | `from`, `to`, `portAId`, `portBId`, `wiringId`, `route`, `route3d`, free-text `portA`/`portB` | Cable and explicit endpoint links. Keep free-text terminal hints and length provenance |
| `port` | `deviceId`, `connected`, `number`, `portRole`, `signal` | Terminal and optional internal peer. Preserve incomplete or one-way links for review |
| `note` | `deviceId`, tags, checklist, text and attachments | Documentation linked by ID where available |
| `wiring` | `wires`, `connectorFamily`, `source`, `verified` | Versionable wiring documentation with source and verification state |
| `test` | `deviceId`, `cableId`, `targetType`, method, result, `measurement` | Historical test observations with recorded target and method |
| `service` | `deviceId`, date, symptom, cause, action, next | Maintenance history |
| `material` | quantity, used, unit, price, supplier | Stock record with current quantities |
| `expense` | quantity, unit, price, category | Estimate/cost line with legacy currency context |
| `reference` | source text/URL, version, verification date, attachments | Source document and provenance |
| `task` | `deviceId`, due date, priority, checklist | Project or global work item |
| `template` | `fields`, `fieldDefs[]` with IDs | Spec template. Preserve matching `custom:*` and `custom-id:*` properties on records |

Documentation can link to equipment in another project through a shared physical location. Preserve those IDs and review inconsistencies rather than enforcing project-ID equality. Legacy site IDs remain distinct even when display names and addresses coincide. An unlinked site remains addressable by its own ID. Missing targets, wrong kinds, unexpected values, self-links, parent cycles and cable terminals owned by a different endpoint remain in the payload with a report. A matching ID and kind means the link resolves, while domain validity and provenance still require review.

## Target projection for P0-03

- Use PostgreSQL as server authority. Start with an additive versioned record store keyed by `(workspace_id, legacy_id)`, using `text` for legacy IDs. Index kind, project/scope and versioned change cursor. Preserve record order through an explicit ordinal in the migrated snapshot. Store heterogeneous, unknown, and inactive properties in JSONB. Extract typed columns and link rows only for defined semantics. Hold unresolved links separately from foreign-key-constrained links.
- Keep old geometry, type-specific units and dates in their original representation until dedicated transformations exist. Treat measurement origin, method and confidence as separate fields. New provenance may start as unknown. Keep empty strings, null, zero, false, inactive specs and unrecognized values distinct. Add stable location/point/unit attribution only from explicit mappings.
- Separate file bytes from record JSON. Per-record file links preserve attachment order, labels, model name, declared MIME and provenance even when the same bytes appear multiple times. Content hashes verify bytes. Validate file type, limits and access separately before rendering or parsing it.
- Server mutations update the record and its change cursor atomically. Durable local data and outbox writes belong to the same transaction. Use stable operation IDs, per-record optimistic versions and tombstones for safe replay, and preserve three-way merge behavior for disjoint edits. Rekeying, implicit dedup by names or serials, and unfenced dual writers would break identity or recovery.

## Reversible staging format

`server/migration/workspace-plan.mjs` (originally `scripts/migration/workspace-plan.mjs`, relocated during ENG-24.1) plans and restores JSON in memory. The version 2 staging manifest contains original top-level metadata, ordered records, extracted file links, SHA-256-keyed blobs, and the canonical source digest. Version 2 here identifies the rehearsal format. UI backup remains version 1.

The only extracted slots are `attachments[i].url`, floor `background`, and floor/device `modelGLB`. Reassemble each Base64 data URL with its original header and canonical encoded bytes. Preserve empty, external, malformed, percent-encoded and unsupported variants in place and report the unexpected nonempty values. Keep IFC-to-GLB and DXF-derived metadata on the floor. The original IFC or DXF can be recovered only when separately stored, for example as an attachment. Other binary-like or future fields remain opaque JSON, and URLs are never fetched.

The planner preserves array order and canonicalizes object key order. It rejects malformed records, blank identities, duplicate IDs, unsupported source versions, and IndexedDB-state envelopes. Unknown kinds with valid identities are retained and reported. Restore verifies checksums, link destinations and occupancy, blob coverage and the reconstructed source digest before returning a legacy envelope. This demonstrates semantic JSON recovery. The separately retained original backup preserves whitespace, duplicate JSON keys before parsing, and other source-byte details.

## Migration and rollback gate

1. With owner approval, freeze a revision for a live cutover, collect a PostgreSQL backup and browser state locally, and record their digests. Rehearse a real backup restore on a different empty PostgreSQL instance and reconcile any unsent IndexedDB changes before touching client storage. Keep the original snapshots and volume.
2. Stage additive schema and batch the deterministic import under a source digest and version. Resume or no-op on identical committed batches, verify blob bytes before creating links, and compare counts by kind, ordered IDs, revision, raw values, relations and file hashes. Flag unresolved identities and obtain review before using relational projections that depend on them.
3. Fence writes during the switch so the snapshot and incremental store have one authority at each stage. First verify read parity, interrupted import, retry, concurrent edit and rollback on synthetic PostgreSQL. Commit the read/write switch transactionally at the checked source revision. Keep the legacy read/export path until recovery checks pass.
4. Before accepting writes in the new format, rollback switches back to the untouched legacy row. Once new writes are accepted, freeze writes and reverse-export or replay all committed operations and linked bytes into a verified legacy-compatible snapshot before switching back. A code revert alone could discard recent work. Retain the post-switch journal and backup until counts, IDs, files and recent updates are checked.

## Reproduction and scope

```sh
npm test
npm run test:migration
npm run test:db -- --engine=docker --browser
```

The dedicated command accepts only the built-in synthetic fixture. It serializes and restores the manifest in memory and prints summary counts, hash and diagnostics. At 1,171 records it covered 17 kinds, 3,254 explicit links and 76 extracted file links backed by 58 distinct blobs. Four legacy sites lacked an explicit parent and stayed distinct. The tests also cover corrupt and missing blobs, malformed records, uncertain references and future fields. The disposable PostgreSQL integration passed with an in-memory stage and restore of the serialized workspace read after reconnect. The actual SQL migration, frozen-write cutover, and PostgreSQL recovery drill remain deliverables for P0-03/P0-08.

See [PostgreSQL JSON data types](https://www.postgresql.org/docs/17/datatype-json.html) and [PostgreSQL SQL dump and restore](https://www.postgresql.org/docs/17/backup-dump.html).
