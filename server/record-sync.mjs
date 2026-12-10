import { fingerprintJson, planWorkspace } from './migration/workspace-plan.mjs';
import { sha256 } from './record-files.mjs';
import { fileHashPattern } from '../shared/contracts/record-sync.js';
import { thumbnailFor } from './record-thumbnail.mjs';
import { workspaceBodyLimit, workspaceRecordLimit } from './workspace-limits.mjs';
import { workspaceId as localWorkspaceId, maxBatchSize, fileByteLimit, feedByteBudget } from './record-sync/limits.mjs';
import { RecordSyncError } from './record-sync/errors.mjs';
import { transaction } from './record-sync/transaction.mjs';
import { stateFor, requireStaged, workspaceFor, allRecords, verifyFiles, storeBlobs, storeRecords, hydrate } from './record-sync/queries.mjs';
import { operationInput, acknowledgement } from './record-sync/operation.mjs';
import { planWrite } from './record-sync/plan-write.mjs';
import { postgresIdentity } from './identity/postgres-identity.mjs';
import { createWorkspaceAccess } from './identity/workspace-access.mjs';

// Keep existing repository and error exports stable for routes, scripts and tests.
export { RecordSyncError, maxBatchSize, fileByteLimit };

export function postgresRecordSync(pool, { rehearsal = false } = {}) {
  return recordSyncForWorkspace(pool, localWorkspaceId, rehearsal);
}

// Server-only rehearsal. Never register this in the existing local routes.
// The principal must come from trusted verification, never request JSON.
// No default workspace, local data auto-claim, or administrative capabilities.
export function postgresScopedRecordSyncForRehearsal(pool, { workspaceId, principal } = {}) {
  if (typeof workspaceId !== 'string' || !workspaceId.trim() || workspaceId !== workspaceId.trim() ||
      workspaceId === localWorkspaceId || typeof principal?.userId !== 'string' || !principal.userId.trim()) {
    throw new Error('Explicit non-local workspace and verified principal required');
  }
  const identity = Object.freeze({ userId: principal.userId });
  const authorize = (db, action) => createWorkspaceAccess(
    postgresIdentity(db, { lockMembership: action === 'write' }).lookupMembership,
  )(identity, workspaceId, action);
  const { mode, snapshot, readRecord, changesSince, apply, upload, file } =
    recordSyncForWorkspace(pool, workspaceId, false, authorize);
  return Object.freeze({ mode, snapshot, readRecord, changesSince, apply, upload, file });
}

function recordSyncForWorkspace(pool, workspaceId, rehearsal, authorize) {
  async function guard(db, lock = false) {
    if (authorize) await authorize(db, lock ? 'write' : 'read');
    const workspace = await workspaceFor(db, workspaceId, lock);
    if (!rehearsal && workspace?.mode !== 'records') {
      throw new RecordSyncError(409, 'workspace-in-legacy-mode');
    }
  }

  async function mode() {
    const readMode = async db => {
      if (authorize) await authorize(db, 'read');
      const workspace = await workspaceFor(db, workspaceId);
      return { mode: workspace.mode, rollbackCursor: workspace.rollbackCursor, rollbackSource: workspace.rollbackSource };
    };
    return authorize
      ? transaction(pool, readMode, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
      : readMode(pool);
  }

  async function activate(expectedRevision, sourceHash) {
    return transaction(pool, async db => {
      const workspace = await workspaceFor(db, workspaceId, true);
      const state = requireStaged(await stateFor(db, workspaceId, true));
      if (state.sourceHash !== sourceHash || state.sourceRevision !== expectedRevision) {
        throw new RecordSyncError(409, 'staged-source-differs');
      }
      if (workspace.mode === 'records') return { mode: 'records', sourceHash, revision: expectedRevision };
      if (workspace.revision !== expectedRevision || state.cursor !== 0) {
        throw new RecordSyncError(409, 'cutover-source-changed');
      }
      const { rows: [legacy] } = await db.query(
        'SELECT id, revision, data, updated_at AS "updatedAt" FROM workspace WHERE id = $1', [workspaceId],
      );
      const recordData = (await hydrate(db, workspaceId, await allRecords(db, workspaceId))).map(entry => entry.record);
      if (fingerprintJson({ ...legacy, updatedAt: legacy.updatedAt.toISOString(), data: recordData }) !== sourceHash
          || fingerprintJson(legacy.data) !== fingerprintJson(recordData)) {
        throw new RecordSyncError(409, 'staged-snapshot-mismatch');
      }
      await db.query("UPDATE workspace SET sync_authority = 'records' WHERE id = $1", [workspaceId]);
      return { mode: 'records', sourceHash, revision: expectedRevision };
    });
  }

  async function rollback(expectedCursor, sourceHash) {
    return transaction(pool, async db => {
      const workspace = await workspaceFor(db, workspaceId, true);
      if (workspace.mode === 'legacy' && workspace.rollbackSource === sourceHash
          && workspace.rollbackCursor === expectedCursor) {
        return { mode: 'legacy', cursor: expectedCursor, revision: workspace.revision };
      }
      if (workspace.mode !== 'records') throw new RecordSyncError(409, 'workspace-in-legacy-mode');
      const state = requireStaged(await stateFor(db, workspaceId, true));
      if (state.cursor !== expectedCursor || state.sourceHash !== sourceHash) {
        throw new RecordSyncError(409, 'rollback-cursor-changed', { cursor: state.cursor });
      }
      const records = await hydrate(db, workspaceId, await allRecords(db, workspaceId));
      const data = records.flatMap(entry => entry.record === null ? [] : [entry.record]);
      if (data.length > workspaceRecordLimit || Buffer.byteLength(JSON.stringify({
        revision: workspace.revision + 1, data,
      })) > workspaceBodyLimit) {
        throw new RecordSyncError(409, 'rollback-exceeds-legacy-limits');
      }
      const { rows: [restored] } = await db.query(`
        UPDATE workspace SET sync_authority = 'legacy', data = $2::jsonb,
          revision = revision + 1, updated_at = now(), sync_rollback_cursor = $3, sync_rollback_source = $4
        WHERE id = $1 RETURNING revision
      `, [workspaceId, JSON.stringify(data), expectedCursor, sourceHash]);
      await db.query('UPDATE workspace_record_state SET retired = true WHERE workspace_id = $1', [workspaceId]);
      return { mode: 'legacy', cursor: expectedCursor, revision: restored.revision };
    });
  }

  async function stage(expectedRevision) {
    return transaction(pool, async db => {
      // Hold the legacy writer's row lock until all staged rows and the marker commit.
      const { rows: [legacy] } = await db.query(`
        SELECT id, revision, data, updated_at AS "updatedAt", sync_authority AS mode
        FROM workspace WHERE id = $1 FOR UPDATE
      `, [workspaceId]);
      if (!legacy || legacy.revision !== expectedRevision) {
        throw new RecordSyncError(409, 'source-revision-changed', { revision: legacy?.revision ?? null });
      }
      const { mode: legacyMode, ...source } = legacy;
      const { manifest, report } = planWorkspace({ ...source, updatedAt: source.updatedAt.toISOString() });
      const previous = await stateFor(db, workspaceId);
      if (previous?.retired) throw new RecordSyncError(409, 'staged-generation-retired');
      if (previous?.sourceRevision === expectedRevision && previous.sourceHash === manifest.sourceHash) {
        return { ...previous, alreadyStaged: true };
      }
      if (previous && (previous.cursor !== 0 || legacyMode !== 'legacy')) {
        throw new RecordSyncError(409, 'staged-source-differs');
      }

      const entries = manifest.records.map(({ record, files }, position) => ({
        id: record.id, version: 1, position, record, files,
      }));
      if (previous) {
        // This generation has never accepted a write. Replace its staged projection atomically.
        await db.query('DELETE FROM workspace_record WHERE workspace_id = $1', [workspaceId]);
      }
      await db.query(`
        INSERT INTO workspace_record_state (workspace_id, source_revision, source_hash, next_position)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (workspace_id) DO UPDATE SET source_revision = EXCLUDED.source_revision,
          source_hash = EXCLUDED.source_hash, next_position = EXCLUDED.next_position
      `, [workspaceId, expectedRevision, manifest.sourceHash, entries.length]);
      await storeBlobs(db, workspaceId, new Map(Object.entries(manifest.blobs)));
      await storeRecords(db, workspaceId, entries);
      return {
        sourceRevision: expectedRevision, sourceHash: manifest.sourceHash,
        cursor: 0, nextPosition: entries.length, alreadyStaged: false, report,
      };
    });
  }

  async function snapshot(separateFiles = false) {
    return transaction(pool, async db => {
      await guard(db);
      const { cursor, sourceRevision, sourceHash } = requireStaged(await stateFor(db, workspaceId));
      const rows = await allRecords(db, workspaceId);
      return { cursor, sourceRevision, sourceHash, records: separateFiles ? rows : await hydrate(db, workspaceId, rows) };
    }, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  }

  async function readRecord(id, separateFiles = false) {
    return transaction(pool, async db => {
      await guard(db);
      const { rows: [record] } = await db.query(`
        SELECT item.record_id AS id, item.version, item.position, item.payload AS record, item.files
        FROM workspace_record_state AS state
        LEFT JOIN workspace_record AS item ON item.workspace_id = state.workspace_id AND item.record_id = $2
        WHERE state.workspace_id = $1 AND NOT state.retired
      `, [workspaceId, id]);
      if (!record) throw new RecordSyncError(409, 'workspace-not-staged');
      if (record.id === null) throw new RecordSyncError(404, 'record-not-found');
      if (separateFiles) return record;
      const [entry] = await hydrate(db, workspaceId, [record]);
      return entry;
    }, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  }

  async function changesSince(after, limit, separateFiles = false) {
    if (!Number.isInteger(after) || after < 0 || !Number.isInteger(limit) || limit < 1 || limit > maxBatchSize) {
      throw new RecordSyncError(400, 'invalid-cursor-or-limit');
    }
    return transaction(pool, async db => {
      await guard(db);
      const { cursor: head, sourceHash } = requireStaged(await stateFor(db, workspaceId));
      if (after > head) throw new RecordSyncError(409, 'cursor-ahead-of-workspace', { head });
      // Each page contains complete transactions. Later commits remain beyond this read's head.
      const { rows } = await db.query(`
        WITH candidates AS (
          SELECT cursor, request_bytes FROM workspace_record_batch
          WHERE workspace_id = $1 AND cursor > $2 AND cursor <= $3
          ORDER BY cursor LIMIT $4
        ), page AS (
          SELECT cursor, sum(request_bytes) OVER (ORDER BY cursor) AS total,
                 row_number() OVER (ORDER BY cursor) AS seq
          FROM candidates
        )
        SELECT batch.cursor, batch.changes FROM page
        JOIN workspace_record_batch batch ON batch.workspace_id = $1 AND batch.cursor = page.cursor
        WHERE page.total <= $5 OR page.seq = 1
        ORDER BY batch.cursor
      `, [workspaceId, after, head, limit, feedByteBudget]);
      const entries = rows.flatMap(batch => batch.changes);
      const records = separateFiles ? entries : await hydrate(db, workspaceId, entries);
      let start = 0;
      const batches = rows.map(({ cursor, changes }) => {
        const end = start + changes.length;
        const page = { cursor, changes: records.slice(start, end) };
        start = end;
        return page;
      });
      return { head, sourceHash, cursor: batches.at(-1)?.cursor ?? after, batches };
    }, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  }

  async function apply(operation) {
    const { ids, requestHash, requestBytes, blobs, prepared } = operationInput(operation);
    const { operationId, sourceHash } = operation;
    return transaction(pool, async db => {
      await guard(db, true);
      // Allocating cursors under the workspace row lock makes commit order and feed order match.
      const state = requireStaged(await stateFor(db, workspaceId, true));
      if ((!rehearsal || sourceHash !== undefined) && sourceHash !== state.sourceHash) {
        throw new RecordSyncError(409, 'workspace-source-changed');
      }
      const { rows: [replay] } = await db.query(`
        SELECT cursor, request_hash AS "requestHash", changes FROM workspace_record_batch
        WHERE workspace_id = $1 AND operation_id = $2
      `, [workspaceId, operationId]);
      if (replay) {
        if (replay.requestHash !== requestHash) throw new RecordSyncError(409, 'operation-id-reused');
        return acknowledgement(replay.cursor, replay.changes);
      }

      const { rows } = await db.query(`
        SELECT record_id AS id, version, position, payload IS NULL AS deleted
        FROM workspace_record WHERE workspace_id = $1 AND record_id = ANY($2::text[])
      `, [workspaceId, ids]);
      const { entries, nextPosition } = planWrite(rows, prepared, state);
      const cursor = state.cursor + 1;
      await verifyFiles(db, workspaceId, blobs, entries);
      await storeBlobs(db, workspaceId, blobs);
      await storeRecords(db, workspaceId, entries);
      await db.query(`
        INSERT INTO workspace_record_batch (workspace_id, cursor, operation_id, request_hash, request_bytes, changes)
        VALUES ($1, $2, $3, $4, $5, $6::jsonb)
      `, [workspaceId, cursor, operationId, requestHash, requestBytes, JSON.stringify(entries)]);
      await db.query(`
        UPDATE workspace_record_state SET cursor = $2, next_position = $3 WHERE workspace_id = $1
      `, [workspaceId, cursor, nextPosition]);
      return acknowledgement(cursor, entries);
    }, authorize ? 'BEGIN ISOLATION LEVEL READ COMMITTED' : 'BEGIN');
  }

  async function upload(hash, bytes, sourceHash) {
    if (!Buffer.isBuffer(bytes) || bytes.length > fileByteLimit) throw new RecordSyncError(413, 'file-too-large');
    if (!fileHashPattern.test(hash) || sha256(bytes) !== hash) throw new RecordSyncError(400, 'file-hash-mismatch');
    await transaction(pool, async db => {
      await guard(db, true);
      if (requireStaged(await stateFor(db, workspaceId)).sourceHash !== sourceHash) {
        throw new RecordSyncError(409, 'workspace-source-changed');
      }
      await db.query(`
        INSERT INTO workspace_record_blob (workspace_id, hash, bytes) VALUES ($1, $2, $3)
        ON CONFLICT (workspace_id, hash) DO NOTHING
      `, [workspaceId, hash, bytes]);
    }, authorize ? 'BEGIN ISOLATION LEVEL READ COMMITTED' : 'BEGIN');
  }

  async function file(hash, variant) {
    if (authorize) {
      // Read authorization and bytes in the same snapshot. A viewer may read
      // thumbnails; do not persist generated thumbnails through a read grant.
      if (typeof hash !== 'string' || !fileHashPattern.test(hash) || !['head', 'raw', 'thumbnail'].includes(variant)) {
        throw new RecordSyncError(400, 'invalid-file-request');
      }
      const blob = await transaction(pool, async db => {
        await guard(db);
        requireStaged(await stateFor(db, workspaceId));
        if (variant === 'head') {
          const { rowCount } = await db.query(
            'SELECT 1 FROM workspace_record_blob WHERE workspace_id = $1 AND hash = $2', [workspaceId, hash],
          );
          if (!rowCount) throw new RecordSyncError(404, 'file-not-found');
          return null;
        }
        const { rows: [entry] } = await db.query(
          'SELECT bytes, thumbnail FROM workspace_record_blob WHERE workspace_id = $1 AND hash = $2', [workspaceId, hash],
        );
        if (!entry) throw new RecordSyncError(404, 'file-not-found');
        return entry;
      }, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      if (variant === 'head') return null;
      if (variant === 'raw') return blob.bytes;
      const thumbnail = blob.thumbnail || await thumbnailFor(blob.bytes);
      if (!thumbnail) throw new RecordSyncError(404, 'thumbnail-not-available');
      return thumbnail;
    }

    await guard(pool);
    requireStaged(await stateFor(pool, workspaceId));
    if (variant === 'head') {
      const { rowCount } = await pool.query(
        'SELECT 1 FROM workspace_record_blob WHERE workspace_id = $1 AND hash = $2', [workspaceId, hash],
      );
      if (!rowCount) throw new RecordSyncError(404, 'file-not-found');
      return null;
    }
    const { rows: [blob] } = await pool.query(
      'SELECT bytes, thumbnail FROM workspace_record_blob WHERE workspace_id = $1 AND hash = $2', [workspaceId, hash],
    );
    if (!blob) throw new RecordSyncError(404, 'file-not-found');
    if (variant === 'raw') return blob.bytes;
    if (blob.thumbnail) return blob.thumbnail;
    const thumbnail = await thumbnailFor(blob.bytes);
    if (!thumbnail) throw new RecordSyncError(404, 'thumbnail-not-available');
    await pool.query(
      'UPDATE workspace_record_blob SET thumbnail = $3 WHERE workspace_id = $1 AND hash = $2 AND thumbnail IS NULL',
      [workspaceId, hash, thumbnail],
    );
    return thumbnail;
  }

  return { stage, activate, rollback, mode, snapshot, readRecord, changesSince, apply, upload, file };
}
