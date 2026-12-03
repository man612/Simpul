import { fingerprintJson, planWorkspace } from '../scripts/migration/workspace-plan.mjs';
import { restoreRecordFiles, separateRecordFiles } from './record-files.mjs';
import { batchLimit } from '../src/record-sync/model.js';

const workspaceId = 'local';
const maxCounter = 2147483647;
export const maxBatchSize = batchLimit;
const feedByteBudget = 4 * 1024 * 1024;

export class RecordSyncError extends Error {
  constructor(statusCode, code, detail = {}) {
    super(code);
    this.name = 'RecordSyncError';
    this.statusCode = statusCode;
    this.detail = { error: code, ...detail };
  }
}

async function transaction(pool, run, begin = 'BEGIN') {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query(begin);
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}

async function stateFor(db, lock = false) {
  const { rows: [state] } = await db.query(`
    SELECT source_revision AS "sourceRevision", source_hash AS "sourceHash",
           cursor, next_position AS "nextPosition"
    FROM workspace_record_state WHERE workspace_id = $1
    ${lock ? 'FOR UPDATE' : ''}
  `, [workspaceId]);
  return state;
}

function requireStaged(state) {
  if (!state) throw new RecordSyncError(409, 'workspace-not-staged');
  return state;
}

async function storeBlobs(db, blobs) {
  if (!blobs.size) return;
  await db.query(`
    INSERT INTO workspace_record_blob (workspace_id, hash, bytes)
    SELECT $1, hash, decode(base64, 'base64')
    FROM jsonb_to_recordset($2::jsonb) AS input(hash text, base64 text)
    ON CONFLICT (workspace_id, hash) DO NOTHING
  `, [workspaceId, JSON.stringify([...blobs].map(([hash, base64]) => ({ hash, base64 })))]);
}

async function storeRecords(db, entries) {
  if (!entries.length) return;
  await db.query(`
    INSERT INTO workspace_record (workspace_id, record_id, version, position, payload, files)
    SELECT $1, id, version, position, record, files
    FROM jsonb_to_recordset($2::jsonb) AS input(id text, version integer, position integer, record jsonb, files jsonb)
    ON CONFLICT (workspace_id, record_id) DO UPDATE
    SET version = EXCLUDED.version, payload = EXCLUDED.payload, files = EXCLUDED.files
  `, [workspaceId, JSON.stringify(entries)]);
}

async function hydrate(db, entries) {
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

function operationInput(operation) {
  const { operationId, changes } = operation ?? {};
  if (typeof operationId !== 'string' || !operationId.trim() || operationId.length > 128
      || !Array.isArray(changes) || !changes.length || changes.length > maxBatchSize) {
    throw new RecordSyncError(400, 'invalid-operation');
  }
  const ids = new Set();
  for (const change of changes) {
    if (!change || typeof change !== 'object') throw new RecordSyncError(400, 'invalid-change');
    const { id, expectedVersion, record } = change;
    if (typeof id !== 'string' || !id.trim() || ids.has(id)
        || (expectedVersion !== null && (!Number.isInteger(expectedVersion) || expectedVersion <= 0 || expectedVersion > maxCounter))
        || (record === null ? expectedVersion === null : record?.id !== id
          || typeof record.kind !== 'string' || !record.kind.trim() || typeof record.name !== 'string')) {
      throw new RecordSyncError(400, 'invalid-change');
    }
    ids.add(id);
  }
  try {
    const json = JSON.stringify(changes);
    const requestBytes = Buffer.byteLength(json);
    const requestHash = fingerprintJson(changes);
    const blobs = new Map();
    const prepared = changes.map(({ id, expectedVersion, record }) => ({
      id, expectedVersion,
      ...(record === null ? { record, files: [] } : separateRecordFiles(structuredClone(record), blobs)),
    }));
    return { ids: [...ids], requestHash, requestBytes, blobs, prepared };
  } catch {
    throw new RecordSyncError(400, 'invalid-change');
  }
}

const acknowledgement = (cursor, changes) => ({
  cursor,
  versions: changes.map(({ id, version }) => ({ id, version })),
});

export function postgresRecordSync(pool) {
  async function stage(expectedRevision) {
    return transaction(pool, async db => {
      // Hold the legacy writer's row lock until all staged rows and the marker commit.
      const { rows: [legacy] } = await db.query(`
        SELECT id, revision, data, updated_at AS "updatedAt"
        FROM workspace WHERE id = $1 FOR UPDATE
      `, [workspaceId]);
      if (!legacy || legacy.revision !== expectedRevision) {
        throw new RecordSyncError(409, 'source-revision-changed', { revision: legacy?.revision ?? null });
      }
      const { manifest, report } = planWorkspace({ ...legacy, updatedAt: legacy.updatedAt.toISOString() });
      const previous = await stateFor(db);
      if (previous) {
        if (previous.sourceRevision !== expectedRevision || previous.sourceHash !== manifest.sourceHash) {
          throw new RecordSyncError(409, 'staged-source-differs');
        }
        return { ...previous, alreadyStaged: true };
      }

      const entries = manifest.records.map(({ record, files }, position) => ({
        id: record.id, version: 1, position, record, files,
      }));
      await db.query(`
        INSERT INTO workspace_record_state (workspace_id, source_revision, source_hash, next_position)
        VALUES ($1, $2, $3, $4)
      `, [workspaceId, expectedRevision, manifest.sourceHash, entries.length]);
      await storeBlobs(db, new Map(Object.entries(manifest.blobs)));
      await storeRecords(db, entries);
      return {
        sourceRevision: expectedRevision, sourceHash: manifest.sourceHash,
        cursor: 0, nextPosition: entries.length, alreadyStaged: false, report,
      };
    });
  }

  async function snapshot() {
    return transaction(pool, async db => {
      const { cursor, sourceRevision, sourceHash } = requireStaged(await stateFor(db));
      const { rows } = await db.query(`
        SELECT record_id AS id, version, position, payload AS record, files
        FROM workspace_record WHERE workspace_id = $1 ORDER BY position
      `, [workspaceId]);
      return { cursor, sourceRevision, sourceHash, records: await hydrate(db, rows) };
    }, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  }

  async function readRecord(id) {
    const { rows: [record] } = await pool.query(`
      SELECT item.record_id AS id, item.version, item.position, item.payload AS record, item.files
      FROM workspace_record_state AS state
      LEFT JOIN workspace_record AS item ON item.workspace_id = state.workspace_id AND item.record_id = $2
      WHERE state.workspace_id = $1
    `, [workspaceId, id]);
    if (!record) throw new RecordSyncError(409, 'workspace-not-staged');
    if (record.id === null) throw new RecordSyncError(404, 'record-not-found');
    const [entry] = await hydrate(pool, [record]);
    return entry;
  }

  async function changesSince(after, limit) {
    if (!Number.isInteger(after) || after < 0 || !Number.isInteger(limit) || limit < 1 || limit > maxBatchSize) {
      throw new RecordSyncError(400, 'invalid-cursor-or-limit');
    }
    const { cursor: head, sourceHash } = requireStaged(await stateFor(pool));
    if (after > head) throw new RecordSyncError(409, 'cursor-ahead-of-workspace', { head });
    // Each page contains complete transactions. Later commits remain beyond this read's head.
    const { rows } = await pool.query(`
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
    const records = await hydrate(pool, rows.flatMap(batch => batch.changes));
    let start = 0;
    const batches = rows.map(({ cursor, changes }) => {
      const end = start + changes.length;
      const page = { cursor, changes: records.slice(start, end) };
      start = end;
      return page;
    });
    return { head, sourceHash, cursor: batches.at(-1)?.cursor ?? after, batches };
  }

  async function apply(operation) {
    const { ids, requestHash, requestBytes, blobs, prepared } = operationInput(operation);
    const { operationId, sourceHash } = operation;
    return transaction(pool, async db => {
      // Allocating cursors under the workspace row lock makes commit order and feed order match.
      const state = requireStaged(await stateFor(db, true));
      if (sourceHash !== undefined && sourceHash !== state.sourceHash) {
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
      const current = new Map(rows.map(row => [row.id, row]));
      const conflicts = [];
      for (const { id, expectedVersion, record } of prepared) {
        const previous = current.get(id);
        const version = previous?.version ?? null;
        if (version !== expectedVersion || (record === null && previous?.deleted)) {
          conflicts.push({ id, version, deleted: previous?.deleted ?? false });
        }
      }
      if (conflicts.length) throw new RecordSyncError(409, 'record-version-conflict', { conflicts });

      let nextPosition = state.nextPosition;
      const entries = prepared.map(({ id, expectedVersion, record, files }) => ({
        id, version: (expectedVersion ?? 0) + 1,
        position: current.get(id)?.position ?? nextPosition++,
        record, files,
      }));
      const cursor = state.cursor + 1;
      await storeBlobs(db, blobs);
      await storeRecords(db, entries);
      await db.query(`
        INSERT INTO workspace_record_batch (workspace_id, cursor, operation_id, request_hash, request_bytes, changes)
        VALUES ($1, $2, $3, $4, $5, $6::jsonb)
      `, [workspaceId, cursor, operationId, requestHash, requestBytes, JSON.stringify(entries)]);
      await db.query(`
        UPDATE workspace_record_state SET cursor = $2, next_position = $3 WHERE workspace_id = $1
      `, [workspaceId, cursor, nextPosition]);
      return acknowledgement(cursor, entries);
    });
  }

  return { stage, snapshot, readRecord, changesSince, apply };
}
