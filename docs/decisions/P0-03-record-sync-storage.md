# P0-03 PostgreSQL record storage and sync rehearsal

## Scope

P0-03 implements the staging repository, HTTP contract and IndexedDB outbox exercised by the disposable PostgreSQL and browser runners. The normal build starts with the legacy workspace repository. Application cutover is subsequent P0-03 work. This staging design follows the [P0-02 data contract](P0-02-workspace-data-contract.md).

## Storage and staging

- `workspace_record_state` identifies the source revision and canonical snapshot hash, and tracks the committed change cursor and next record position. Staging holds the legacy row lock, verifies the requested revision, imports all rows and supported file bytes, and commits the marker in the same transaction. Identical source retries return the existing marker. A newer or changed source requires review. The legacy row remains available for comparison.
- `workspace_record` holds the preserved legacy ID and position, optimistic version, unknown fields in JSONB and file links. A deletion writes a tombstone with the incremented version. Recreating a deleted ID requires its tombstone version. Initial records start at version 1. Edits retain the staged position and new IDs append. This ordering is part of the staged API contract.
- `workspace_record_blob` stores supported Base64 data URL bytes in PostgreSQL `bytea`, keyed by workspace and SHA-256. The record and batch payloads hold file headers and hashes. Reads reconstruct the original URLs and verify hashes. Unsupported values stay in their original JSON slots. Thumbnails and separate upload/download transport are upcoming.
- `workspace_record_batch` stores one cursor per committed atomic batch, plus an operation ID, request hash and change history. The workspace state row serializes commits so a reader cannot skip a late commit with an earlier cursor. Optimistic versions detect edits against stale records. Independent records can both commit. Replays of the same request return the original receipt after reconnect or backup restore. A reused operation ID with different content returns a conflict.

The new SQL is additive and runs only through the staging setup. Every write is parameterized. Large test payloads are kept inside a temporary PostgreSQL container. [PostgreSQL row locks](https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS) · [PostgreSQL transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html)

## Staged API

| Request | Contract |
|---|---|
| `GET /api/records/snapshot` | Returns the committed cursor, source revision/hash and ordered entries `{ id, version, position, record }` from one repeatable read. A tombstone has `record: null`. |
| `GET /api/records/item?id=…` | Returns one entry or a 404 for an unknown ID. |
| `GET /api/records/changes?after=…&limit=…` | Returns complete batches using a keyset cursor, source hash and a committed head. Pages target a 4 MiB cumulative request-size budget and always include the next complete batch even if a single batch is larger. Persist the page cursor only after applying the whole page locally. |
| `POST /api/records/operations` | Accepts one stable `operationId`, the staged source hash when supplied, and up to 100 distinct items `{ id, expectedVersion, record }`. Null version creates a never-seen ID, and null record deletes a current ID. The response acknowledges this operation with its cursor and per-record versions. A version conflict identifies the current versions and tombstones. |

A write receipt can arrive after unrelated operations. Clients should consume the change feed from the last locally applied cursor after receiving a receipt. Retry with the original operation ID and body after an ambiguous network response. On an explicit version conflict, retain the pending local change, fetch current versions, apply the application's field-level merge rules and submit the rebased operation with a new ID. The staged client uses that flow with the existing detail/editor and conflict UI.

## Verification and next gate

```sh
npm run test:sync-db -- --engine=docker
npm run test:sync-db -- --engine=podman
```

The runner used PostgreSQL 17.12 and the 1,171-record, 17-kind fixture. It verifies exact source parity, concurrent staging, stale-source rejection, induced transaction failures after earlier writes, batch conflicts and replay, concurrent writes, tombstones and restore, reconnect, complete cursor replay, and file deduplication. A single note edit sent 379 JSON bytes, compared with 801,240 bytes for the legacy fixture array. This is a request-size comparison from the fixture and API rehearsal.

The backup test runs `pg_dump` and `pg_restore` into a second database in the same disposable container. It checks the original workspace, staged records, historical file links, versions, tombstones, cursor and replay receipts, then verifies that the restored store can accept another committed operation.

## Durable offline client

The explicit `record-sync-test` build uses a separate IndexedDB database with confirmed records, pending edits and sync metadata. The metadata stores the last applied cursor, staged source hash, and one immutable in-flight operation body. The normal build keeps its current production entry point and the legacy IndexedDB workspace.

- A local save commits pending record edits in an IndexedDB transaction. Related edits remain in one group up to the server's 100-record batch limit. Sync commits the exact operation ID, expected versions and body before making the POST. If the response is lost, the same operation and body are retried after reopen. If a user saves another edit while a request is outstanding, it remains pending after the earlier operation is acknowledged.
- Acknowledgement stores the receipt cursor. Incoming pages update confirmed rows, rebase pending intents, and advance the cursor together in one read/write transaction. The client consumes every batch after its stored cursor, including independent commits before the receipt. Changed source hashes stop incremental processing and preserve pending edits.
- On an explicit version rejection, the client retires the rejected request and pulls the newer rows. The existing three-way merge rebases disjoint edits, while overlapping edits remain locally available with the existing conflict choices. A rebased request receives a new ID. The first visit needs an online snapshot to initialize this test workspace.
- Browser verification uses two actual Chromium restarts with one disposable profile. It reopens the cached PWA fully offline, loses the response to a committed operation, retries the same request, processes a later local edit, injects a stale-version race and tests conflict resolution. At the end, IndexedDB's cursor matches PostgreSQL's change history and the outbox is empty.

```sh
npm run build:record-sync-test
npm run test:sync-browser -- --engine=docker
```

The harness serves the test build on loopback with disposable PostgreSQL. The test build lands in ignored `test-results/record-sync-dist`. Its application shell is cached through the generated service worker. Local changes in this slice are saved records. Durable unsaved editor drafts remain P0-04. [IndexedDB transaction lifetime](https://github.com/jakearchibald/idb#transaction-lifetime) · [Service worker offline caching](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)

## Remaining cutover work

Separate binary transfer and thumbnails, reconcile existing legacy IndexedDB snapshots and pending changes, and rehearse an authority fence for legacy and incremental writers. Verify reverse export of committed changes before accepting a live rollback. Plan retention and cursor invalidation across live generations before pruning history or switching a live workspace. Production cutover follows the owner approval and backup gate in the P0-02 ADR.
