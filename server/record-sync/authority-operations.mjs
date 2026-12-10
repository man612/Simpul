import { fingerprintJson, planWorkspace } from '../migration/workspace-plan.mjs';
import { workspaceBodyLimit, workspaceRecordLimit } from '../workspace-limits.mjs';
import { RecordSyncError } from './errors.mjs';
import { transaction } from './transaction.mjs';
import {
  stateFor,
  requireStaged,
  workspaceFor,
  allRecords,
  storeBlobs,
  storeRecords,
  hydrate,
} from './queries.mjs';

export function createAuthorityOperations({ pool, workspaceId }) {
  async function activate(expectedRevision, sourceHash) {
    return transaction(pool, async (db) => {
      const workspace = await workspaceFor(db, workspaceId, true);
      const state = requireStaged(await stateFor(db, workspaceId, true));
      if (state.sourceHash !== sourceHash || state.sourceRevision !== expectedRevision) {
        throw new RecordSyncError(409, 'staged-source-differs');
      }
      if (workspace.mode === 'records')
        return { mode: 'records', sourceHash, revision: expectedRevision };
      if (workspace.revision !== expectedRevision || state.cursor !== 0) {
        throw new RecordSyncError(409, 'cutover-source-changed');
      }
      const {
        rows: [legacy],
      } = await db.query(
        'SELECT id, revision, data, updated_at AS "updatedAt" FROM workspace WHERE id = $1',
        [workspaceId],
      );
      const recordData = (await hydrate(db, workspaceId, await allRecords(db, workspaceId))).map(
        (entry) => entry.record,
      );
      if (
        fingerprintJson({
          ...legacy,
          updatedAt: legacy.updatedAt.toISOString(),
          data: recordData,
        }) !== sourceHash ||
        fingerprintJson(legacy.data) !== fingerprintJson(recordData)
      ) {
        throw new RecordSyncError(409, 'staged-snapshot-mismatch');
      }
      await db.query("UPDATE workspace SET sync_authority = 'records' WHERE id = $1", [
        workspaceId,
      ]);
      return { mode: 'records', sourceHash, revision: expectedRevision };
    });
  }

  async function rollback(expectedCursor, sourceHash) {
    return transaction(pool, async (db) => {
      const workspace = await workspaceFor(db, workspaceId, true);
      if (
        workspace.mode === 'legacy' &&
        workspace.rollbackSource === sourceHash &&
        workspace.rollbackCursor === expectedCursor
      ) {
        return { mode: 'legacy', cursor: expectedCursor, revision: workspace.revision };
      }
      if (workspace.mode !== 'records') throw new RecordSyncError(409, 'workspace-in-legacy-mode');
      const state = requireStaged(await stateFor(db, workspaceId, true));
      if (state.cursor !== expectedCursor || state.sourceHash !== sourceHash) {
        throw new RecordSyncError(409, 'rollback-cursor-changed', { cursor: state.cursor });
      }
      const records = await hydrate(db, workspaceId, await allRecords(db, workspaceId));
      const data = records.flatMap((entry) => (entry.record === null ? [] : [entry.record]));
      if (
        data.length > workspaceRecordLimit ||
        Buffer.byteLength(
          JSON.stringify({
            revision: workspace.revision + 1,
            data,
          }),
        ) > workspaceBodyLimit
      ) {
        throw new RecordSyncError(409, 'rollback-exceeds-legacy-limits');
      }
      const {
        rows: [restored],
      } = await db.query(
        `
        UPDATE workspace SET sync_authority = 'legacy', data = $2::jsonb,
          revision = revision + 1, updated_at = now(), sync_rollback_cursor = $3, sync_rollback_source = $4
        WHERE id = $1 RETURNING revision
      `,
        [workspaceId, JSON.stringify(data), expectedCursor, sourceHash],
      );
      await db.query('UPDATE workspace_record_state SET retired = true WHERE workspace_id = $1', [
        workspaceId,
      ]);
      return { mode: 'legacy', cursor: expectedCursor, revision: restored.revision };
    });
  }

  async function stage(expectedRevision) {
    return transaction(pool, async (db) => {
      // Hold the legacy writer's row lock until all staged rows and the marker commit.
      const {
        rows: [legacy],
      } = await db.query(
        `
        SELECT id, revision, data, updated_at AS "updatedAt", sync_authority AS mode
        FROM workspace WHERE id = $1 FOR UPDATE
      `,
        [workspaceId],
      );
      if (!legacy || legacy.revision !== expectedRevision) {
        throw new RecordSyncError(409, 'source-revision-changed', {
          revision: legacy?.revision ?? null,
        });
      }
      const { mode: legacyMode, ...source } = legacy;
      const { manifest, report } = planWorkspace({
        ...source,
        updatedAt: source.updatedAt.toISOString(),
      });
      const previous = await stateFor(db, workspaceId);
      if (previous?.retired) throw new RecordSyncError(409, 'staged-generation-retired');
      if (
        previous?.sourceRevision === expectedRevision &&
        previous.sourceHash === manifest.sourceHash
      ) {
        return { ...previous, alreadyStaged: true };
      }
      if (previous && (previous.cursor !== 0 || legacyMode !== 'legacy')) {
        throw new RecordSyncError(409, 'staged-source-differs');
      }

      const entries = manifest.records.map(({ record, files }, position) => ({
        id: record.id,
        version: 1,
        position,
        record,
        files,
      }));
      if (previous) {
        // This generation has never accepted a write. Replace its staged projection atomically.
        await db.query('DELETE FROM workspace_record WHERE workspace_id = $1', [workspaceId]);
      }
      await db.query(
        `
        INSERT INTO workspace_record_state (workspace_id, source_revision, source_hash, next_position)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (workspace_id) DO UPDATE SET source_revision = EXCLUDED.source_revision,
          source_hash = EXCLUDED.source_hash, next_position = EXCLUDED.next_position
      `,
        [workspaceId, expectedRevision, manifest.sourceHash, entries.length],
      );
      await storeBlobs(db, workspaceId, new Map(Object.entries(manifest.blobs)));
      await storeRecords(db, workspaceId, entries);
      return {
        sourceRevision: expectedRevision,
        sourceHash: manifest.sourceHash,
        cursor: 0,
        nextPosition: entries.length,
        alreadyStaged: false,
        report,
      };
    });
  }

  return { stage, activate, rollback };
}
