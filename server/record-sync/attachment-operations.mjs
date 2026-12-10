import { sha256 } from '../record-files.mjs';
import { fileHashPattern } from '../../shared/contracts/record-sync.js';
import { thumbnailFor } from '../record-thumbnail.mjs';
import { fileByteLimit } from './limits.mjs';
import { RecordSyncError } from './errors.mjs';
import { transaction } from './transaction.mjs';
import { stateFor, requireStaged } from './queries.mjs';

export function createAttachmentOperations({ pool, workspaceId, guard, authorize }) {
  async function upload(hash, bytes, sourceHash) {
    if (!Buffer.isBuffer(bytes) || bytes.length > fileByteLimit)
      throw new RecordSyncError(413, 'file-too-large');
    if (!fileHashPattern.test(hash) || sha256(bytes) !== hash)
      throw new RecordSyncError(400, 'file-hash-mismatch');
    await transaction(
      pool,
      async (db) => {
        await guard(db, true);
        if (requireStaged(await stateFor(db, workspaceId)).sourceHash !== sourceHash) {
          throw new RecordSyncError(409, 'workspace-source-changed');
        }
        await db.query(
          `
        INSERT INTO workspace_record_blob (workspace_id, hash, bytes) VALUES ($1, $2, $3)
        ON CONFLICT (workspace_id, hash) DO NOTHING
      `,
          [workspaceId, hash, bytes],
        );
      },
      authorize ? 'BEGIN ISOLATION LEVEL READ COMMITTED' : 'BEGIN',
    );
  }

  async function file(hash, variant) {
    if (authorize) {
      // Read authorization and bytes in the same snapshot. A viewer may read
      // thumbnails; do not persist generated thumbnails through a read grant.
      if (
        typeof hash !== 'string' ||
        !fileHashPattern.test(hash) ||
        !['head', 'raw', 'thumbnail'].includes(variant)
      ) {
        throw new RecordSyncError(400, 'invalid-file-request');
      }
      const blob = await transaction(
        pool,
        async (db) => {
          await guard(db);
          requireStaged(await stateFor(db, workspaceId));
          if (variant === 'head') {
            const { rowCount } = await db.query(
              'SELECT 1 FROM workspace_record_blob WHERE workspace_id = $1 AND hash = $2',
              [workspaceId, hash],
            );
            if (!rowCount) throw new RecordSyncError(404, 'file-not-found');
            return null;
          }
          const {
            rows: [entry],
          } = await db.query(
            'SELECT bytes, thumbnail FROM workspace_record_blob WHERE workspace_id = $1 AND hash = $2',
            [workspaceId, hash],
          );
          if (!entry) throw new RecordSyncError(404, 'file-not-found');
          return entry;
        },
        'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
      );
      if (variant === 'head') return null;
      if (variant === 'raw') return blob.bytes;
      const thumbnail = blob.thumbnail || (await thumbnailFor(blob.bytes));
      if (!thumbnail) throw new RecordSyncError(404, 'thumbnail-not-available');
      return thumbnail;
    }

    await guard(pool);
    requireStaged(await stateFor(pool, workspaceId));
    if (variant === 'head') {
      const { rowCount } = await pool.query(
        'SELECT 1 FROM workspace_record_blob WHERE workspace_id = $1 AND hash = $2',
        [workspaceId, hash],
      );
      if (!rowCount) throw new RecordSyncError(404, 'file-not-found');
      return null;
    }
    const {
      rows: [blob],
    } = await pool.query(
      'SELECT bytes, thumbnail FROM workspace_record_blob WHERE workspace_id = $1 AND hash = $2',
      [workspaceId, hash],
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

  return { upload, file };
}
