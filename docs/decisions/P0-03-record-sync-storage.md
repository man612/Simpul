# P0-03 Record sync, file transfer, and reversible cutover

## Scope

P0-03 implements the per-record repository, HTTP contract, IndexedDB outbox, separate files, and reversible workspace cutover. The normal build follows the server's authoring mode, with legacy as the default. Integration verification uses a disposable PostgreSQL cluster and Chromium profiles. This staging design follows the [P0-02 data contract](P0-02-workspace-data-contract.md).

## Storage and staging

- `workspace_record_state` identifies the source revision and canonical snapshot hash, and tracks the committed change cursor and next record position. Staging holds the legacy row lock, verifies the requested revision, imports all rows and supported file bytes, and commits the marker in the same transaction. Identical source retries return the existing marker. A new source revision can replace the staged projection before activation, provided it has accepted zero record writes. An active generation retains its source fingerprint. The legacy row remains available for comparison while records are active.
- `workspace_record` holds the preserved legacy ID and position, optimistic version, unknown fields in JSONB and file links. A deletion writes a tombstone with the incremented version. Recreating a deleted ID requires its tombstone version. Initial records start at version 1. Edits retain the staged position and new IDs append. This ordering is part of the staged API contract.
- `workspace_record_blob` stores supported Base64 data URL bytes in PostgreSQL `bytea`, keyed by workspace and SHA-256. The record and batch payloads hold file headers and hashes. The compact wire format references file hashes. The browser verifies and caches original bytes so existing editors, GLB, and backup downloads retain their original URLs and metadata. Unsupported legacy values stay in their original JSON slots.
- `workspace_record_batch` stores one cursor per committed atomic batch, plus an operation ID, request hash and change history. The workspace state row serializes commits so a reader cannot skip a late commit with an earlier cursor. Optimistic versions detect edits against stale records. Independent records can both commit. Replays of the same request return the original receipt after reconnect or backup restore. A reused operation ID with different content returns a conflict.

The new SQL is additive and is installed by explicit staging. Every write is parameterized. Large test payloads are kept inside a temporary PostgreSQL container. [PostgreSQL row locks](https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS) · [PostgreSQL transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html)

## Staged API

| Request | Contract |
|---|---|
| `GET /api/records/snapshot` | Returns the committed cursor, source revision/hash and ordered entries `{ id, version, position, record }` from one repeatable read. A tombstone has `record: null`. |
| `GET /api/records/item?id=…` | Returns one entry or a 404 for an unknown ID. |
| `GET /api/records/changes?after=…&limit=…` | Returns complete batches using a keyset cursor, source hash and a committed head. Pages target a 4 MiB cumulative request-size budget and always include the next complete batch even if a single batch is larger. Persist the page cursor only after applying the whole page locally. |
| `POST /api/records/operations` | Accepts one stable `operationId`, the staged source hash when supplied, and up to 100 distinct items `{ id, expectedVersion, record }`. Null version creates a never-seen ID, and null record deletes a current ID. The response acknowledges this operation with its cursor and per-record versions. A version conflict identifies the current versions and tombstones. |

Pass `files=separate` on snapshot, item and change-feed GETs to receive `files[]` alongside a record with its supported binary slots removed. A writer can send these references on its changed records after checking `HEAD /api/records/files/:hash` and uploading missing bytes with `PUT /api/records/files/:hash`. The server checks the SHA-256 and active source before storing the file, and requires referenced files to exist before committing an operation. GET for the original serves octet-stream with attachment disposition. GET at `/api/records/files/:hash/thumbnail` returns a bounded WebP derivative for supported raster images. Unsupported images and offline detail views use the original. PDF, text, GLB, and other binary originals retain their exact bytes.

A write receipt can arrive after unrelated operations. Clients should consume the change feed from the last locally applied cursor after receiving a receipt. Retry with the original operation ID and body after an ambiguous network response. On an explicit version conflict, retain the pending local change, fetch current versions, apply the application's field-level merge rules and submit the rebased operation with a new ID. The staged client uses that flow with the existing detail/editor and conflict UI.

## Verification and next gate

```sh
npm run test:sync-db -- --engine=docker
npm run test:sync-db -- --engine=podman
```

The runner used PostgreSQL 17.12 and the 1,171-record, 17-kind fixture. It verifies exact source parity, concurrent staging, stale-source rejection, induced transaction failures after earlier writes, batch conflicts and replay, concurrent writes, tombstones and restore, reconnect, complete cursor replay, and file deduplication. A single note edit sent 379 JSON bytes, compared with 801,240 bytes for the legacy fixture array. This is a request-size comparison from the fixture and API rehearsal.

The backup test runs `pg_dump` and `pg_restore` into a second database in the same disposable container. It checks the original workspace, staged records, historical file links, versions, tombstones, cursor and replay receipts, then verifies that the restored store can accept another committed operation.

## Durable offline client

The explicit `record-sync-test` build uses a separate IndexedDB database with confirmed records, pending edits and sync metadata. The metadata stores the last applied cursor, staged source hash, and one immutable in-flight operation body. In the normal build, entry mode comes from `/api/workspace/mode`; cached mode preserves the browser selection during an offline start.

- A local save commits pending record edits in an IndexedDB transaction. Related edits remain in one group up to the server's 100-record batch limit. Sync commits the exact operation ID, expected versions and body before making the POST. If the response is lost, the same operation and body are retried after reopen. If a user saves another edit while a request is outstanding, it remains pending after the earlier operation is acknowledged.
- Acknowledgement stores the receipt cursor. Incoming pages update confirmed rows, rebase pending intents, and advance the cursor together in one read/write transaction. The client consumes every batch after its stored cursor, including independent commits before the receipt. Changed source hashes stop incremental processing and preserve pending edits.
- On an explicit version rejection, the client retires the rejected request and pulls the newer rows. The existing three-way merge rebases disjoint edits, while overlapping edits remain locally available with the existing conflict choices. A rebased request receives a new ID. The first visit needs an online snapshot to initialize this test workspace.
- Browser verification uses two actual Chromium restarts with one disposable profile. It reopens the cached PWA fully offline, loses the response to a committed operation, retries the same request, processes a later local edit, injects a stale-version race and tests conflict resolution. At the end, IndexedDB's cursor matches PostgreSQL's change history and the outbox is empty.

```sh
npm run build:record-sync-test
npm run test:sync-browser -- --engine=docker
```

The harness serves the test build on loopback with disposable PostgreSQL. The test build lands in ignored `test-results/record-sync-dist`. Its application shell is cached through the generated service worker. Local changes in this slice are saved records. Durable unsaved editor drafts remain P0-04. [IndexedDB transaction lifetime](https://github.com/jakearchibald/idb#transaction-lifetime) · [Service worker offline caching](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)

## Cutover and rollback rehearsal

```sh
npm run build
npm run test:sync-cutover -- --engine=docker
```

The integrated test uses the normal build. Chromium starts on the legacy workspace with an offline edit, then reopens after an atomic server switch. The browser merges legacy pending changes into the staged snapshot and preserves explicit review where the common ancestor is unavailable. The legacy writer is fenced in both the API and PostgreSQL, including an older server attempting a direct legacy write.

Two identical photos upload once. Edit requests carry references, a new browser obtains and caches the original, and record detail displays a 320px thumbnail alongside the original download. Rollback restores committed records and byte-exact attachments into the legacy row, advances its revision and fences incremental writes. A clean browser opens on the restored legacy workspace. A browser with unsent work stays on its record cache and can export those changes for review.

## Operator handoff

Use the existing P0-02 approval and local backup/restore gate for any live migration. The following commands act on the configured `DATABASE_URL` and are intended for the authorized operator. Database credentials and backups stay local. Drain and close old clients before switching. Confirm the application image contains this implementation and restart it after schema staging so the service registers the installed sync routes.

```sh
node scripts/workspace-switch.mjs status
node scripts/workspace-switch.mjs stage REVISION
node scripts/workspace-switch.mjs activate REVISION SOURCE_HASH
node scripts/workspace-switch.mjs rollback CURSOR SOURCE_HASH
```

Use the displayed revision and source hash. Inspect the staged summary before activation; if the legacy revision advances first, stage the new revision and review the new hash. The PostgreSQL lock and copy verification prevent activating stale data. Reload clients to pick up the selected mode. Legacy records with no common ancestor or unresolved conflicts require review rather than an inferred merge.

For rollback, capture and review the current committed cursor, reconcile or export unsent browser changes, and invoke rollback with that cursor and source hash. A mismatched cursor, source, or dataset too large for the legacy whole-workspace API leaves record mode active. The retired projection and operation history remain available for diagnosis. A subsequent cutover after retirement requires a separately prepared generation. Browser work that arrives offline during rollback stays in its local cache for export and specific merge review; never bulk-import it over fresh work without inspecting differences. Unsaved editor drafts remain P0-04.
