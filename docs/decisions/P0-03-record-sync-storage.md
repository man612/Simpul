# P0-03 PostgreSQL record storage and sync rehearsal

## Scope

This slice implements a staging repository and an HTTP contract exercised by the disposable PostgreSQL runner. The existing application starts with its legacy workspace repository. The authority switch and IndexedDB client integration are subsequent P0-03 work. This staging design follows the [P0-02 data contract](P0-02-workspace-data-contract.md).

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
| `GET /api/records/changes?after=…&limit=…` | Returns complete batches using a keyset cursor and a committed head. Pages target a 4 MiB cumulative request-size budget and always include the next complete batch even if a single batch is larger. Persist the page cursor only after applying the whole page locally. |
| `POST /api/records/operations` | Accepts one stable `operationId` and up to 100 distinct items `{ id, expectedVersion, record }`. Null version creates a never-seen ID, and null record deletes a current ID. The response acknowledges this operation with its cursor and per-record versions. A version conflict identifies the current versions and tombstones. |

A write receipt can arrive after unrelated operations. Clients should consume the change feed from the last locally applied cursor after receiving a receipt. Retry with the original operation ID and body after an ambiguous network response. On an explicit version conflict, retain the pending local change, fetch current versions, apply the application's field-level merge rules and submit the rebased operation with a new ID. Existing conflict UI and the durable local outbox still need to be wired to this contract.

## Verification and next gate

```sh
npm run test:sync-db -- --engine=docker
npm run test:sync-db -- --engine=podman
```

The runner used PostgreSQL 17.12 and the 1,171-record, 17-kind fixture. It verifies exact source parity, concurrent staging, stale-source rejection, induced transaction failures after earlier writes, batch conflicts and replay, concurrent writes, tombstones and restore, reconnect, complete cursor replay, and file deduplication. A single note edit sent 379 JSON bytes, compared with 801,240 bytes for the legacy fixture array. This is a request-size comparison from the fixture and API rehearsal.

The backup test runs `pg_dump` and `pg_restore` into a second database in the same disposable container. It checks the original workspace, staged records, historical file links, versions, tombstones, cursor and replay receipts, then verifies that the restored store can accept another committed operation.

Before application cutover, implement the durable IndexedDB outbox and atomic local cursor application, verify a disconnected browser restart and reconnect, and separate binary transport and thumbnails. Rehearse an authority fence for both legacy and incremental writers and reverse-export committed changes before accepting a live rollback. Retention for old operations and blobs and cross-generation cursor invalidation should be designed before pruning history or switching a live workspace. Production cutover follows the owner approval and backup gate in the P0-02 ADR.
