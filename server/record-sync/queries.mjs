import { restoreRecordFiles } from '../record-files.mjs';
import { RecordSyncError } from './errors.mjs';

export async function stateFor(db, workspaceId, lock = false) {
  const { rows: [state] } = await db.query(`
    SELECT source_revision AS "sourceRevision", source_hash AS "sourceHash",
           cursor, next_position AS "nextPosition", retired
    FROM workspace_record_state WHERE workspace_id = $1
    ${lock ? 'FOR UPDATE' : ''}
  `, [workspaceId]);
  return state;
}

export function requireStaged(state) {
  if (!state || state.retired) throw new RecordSyncError(409, 'workspace-not-staged');
  return state;
}

export async function workspaceFor(db, workspaceId, lock = false) {
  const { rows: [workspace] } = await db.query(`
    SELECT sync_authority AS mode, revision, sync_rollback_cursor AS "rollbackCursor",
           sync_rollback_source AS "rollbackSource"
    FROM workspace WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}
  `, [workspaceId]);
  return workspace;
}

export async function allRecords(db, workspaceId) {
  const { rows } = await db.query(`
    SELECT record_id AS id, version, position, payload AS record, files
    FROM workspace_record WHERE workspace_id = $1 ORDER BY position
  `, [workspaceId]);
  return rows;
}

export async function verifyFiles(db, workspaceId, blobs, entries) {
  const hashes = [...new Set(entries.flatMap(entry => entry.files.map(file => file.hash)))];
  const needed = hashes.filter(hash => !blobs.has(hash));
  if (!needed.length) return;
  const { rowCount } = await db.query(`
    SELECT hash FROM workspace_record_blob
    WHERE workspace_id = $1 AND hash = ANY($2::text[])
  `, [workspaceId, needed]);
  if (rowCount !== needed.length) throw new RecordSyncError(409, 'file-not-uploaded');
}

export async function storeBlobs(db, workspaceId, blobs) {
  if (!blobs.size) return;
  await db.query(`
    INSERT INTO workspace_record_blob (workspace_id, hash, bytes)
    SELECT $1, hash, decode(base64, 'base64')
    FROM jsonb_to_recordset($2::jsonb) AS input(hash text, base64 text)
    ON CONFLICT (workspace_id, hash) DO NOTHING
  `, [workspaceId, JSON.stringify([...blobs].map(([hash, base64]) => ({ hash, base64 })))]);
}

export async function storeRecords(db, workspaceId, entries) {
  if (!entries.length) return;
  await db.query(`
    INSERT INTO workspace_record (workspace_id, record_id, version, position, payload, files)
    SELECT $1, id, version, position, record, files
    FROM jsonb_to_recordset($2::jsonb) AS input(id text, version integer, position integer, record jsonb, files jsonb)
    ON CONFLICT (workspace_id, record_id) DO UPDATE
    SET version = EXCLUDED.version, payload = EXCLUDED.payload, files = EXCLUDED.files
  `, [workspaceId, JSON.stringify(entries)]);
}

export async function hydrate(db, workspaceId, entries) {
  const hashes = [...new Set(entries.flatMap(entry => entry.files.map(file => file.hash)))];
  const blobs = new Map();
  if (hashes.length) {
    const { rows } = await db.query(`
      SELECT hash, bytes FROM workspace_record_blob
      WHERE workspace_id = $1 AND hash = ANY($2::text[])
    `, [workspaceId, hashes]);
    for (const { hash, bytes } of rows) blobs.set(hash, bytes.toString('base64'));
  }
  const records = restoreRecordFiles(entries, blobs);
  return entries.map(({ id, version, position }, index) => ({ id, version, position, record: records[index] }));
}
