import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  postgresRecordSync,
  postgresScopedRecordSyncForRehearsal,
  RecordSyncError,
} from '../server/record-sync.mjs';
import { operationInput } from '../server/record-sync/operation.mjs';
import { sha256 } from '../server/record-files.mjs';

const hash = 'a'.repeat(64);
const bytes = Buffer.from('synthetic attachment');
const blobHash = sha256(bytes);
const thumbnail = Buffer.from('synthetic cached preview');
const row = {
  id: 'r',
  version: 1,
  position: 0,
  record: { id: 'r', kind: 'note', name: 'Synthetic' },
  files: [],
};
const operation = {
  operationId: 'qa-write',
  sourceHash: hash,
  changes: [{ id: 'r', expectedVersion: 1, record: { ...row.record, name: 'Changed' } }],
};
const state = { cursor: 4, sourceRevision: 2, sourceHash: hash, nextPosition: 1, retired: false };
const principal = { userId: 'qa-user' };
function fixture({
  workspace = { mode: 'records', revision: 2, rollbackCursor: null, rollbackSource: null },
  current = state,
  replay = null,
  fail = null,
  role = 'editor',
} = {}) {
  const calls = [];
  const query = (client) => async (sql, params) => {
    let name;
    let rows = [];
    let rowCount;
    if (/^(BEGIN|COMMIT|ROLLBACK)/.test(sql)) name = sql;
    else if (sql.includes('FROM simpul_workspace_membership')) {
      name = 'membership';
      rows = [{ role, active: true }];
    } else if (sql.includes('FROM workspace WHERE')) {
      name = 'workspace';
      rows = [workspace];
    } else if (sql.includes('FROM workspace_record_state WHERE')) {
      name = 'state';
      rows = [current];
    } else if (sql.includes('LEFT JOIN workspace_record AS item')) {
      name = 'item';
      rows = [row];
    } else if (sql.includes('WITH candidates AS')) {
      name = 'feed';
      rows = [{ cursor: 4, changes: [row] }];
    } else if (sql.includes('FROM workspace_record_batch') && sql.includes('operation_id = $2')) {
      name = 'replay';
      rows = replay ? [replay] : [];
    } else if (sql.includes('payload IS NULL AS deleted')) {
      name = 'versions';
      rows = [{ id: 'r', version: 1, position: 0, deleted: false }];
    } else if (sql.includes('FROM workspace_record WHERE')) {
      name = 'records';
      rows = [row];
    } else if (sql.startsWith('SELECT 1 FROM workspace_record_blob')) {
      name = 'head';
      rowCount = 1;
    } else if (sql.includes('SELECT bytes, thumbnail FROM workspace_record_blob')) {
      name = 'blob';
      rows = [{ bytes, thumbnail }];
    } else if (sql.includes('INSERT INTO workspace_record_blob')) name = 'blob-insert';
    else if (sql.includes('INSERT INTO workspace_record_batch')) name = 'batch-insert';
    else if (sql.includes('INSERT INTO workspace_record (')) name = 'records-insert';
    else if (sql.includes('UPDATE workspace_record_state SET cursor')) name = 'cursor-update';
    else throw Error('Unexpected query: ' + sql);
    calls.push({ name, client, sql, params });
    if (name === fail) throw Error('synthetic query failure');
    return { rows, rowCount: rowCount ?? rows.length };
  };
  const pool = {
    query: query('pool'),
    async connect() {
      calls.push({ name: 'connect' });
      return {
        query: query('tx'),
        release(discard) {
          calls.push({ name: 'release', discard });
        },
      };
    },
  };
  return { calls, pool, names: () => calls.map((c) => c.name) };
}
const scoped = (f) =>
  postgresScopedRecordSyncForRehearsal(f.pool, { workspaceId: 'qa-space', principal });
const readBegin = 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY';
const writeBegin = 'BEGIN ISOLATION LEVEL READ COMMITTED';
const rejectsCode = (promise, code) =>
  assert.rejects(promise, (error) => error instanceof RecordSyncError && error.message === code);

test('repository reads keep one scoped snapshot with exact workspace and authorization order', async () => {
  const f = fixture();
  const repo = scoped(f);
  assert.equal((await repo.snapshot(true)).records[0], row);
  assert.deepEqual(f.names(), [
    'connect',
    readBegin,
    'membership',
    'workspace',
    'state',
    'records',
    'COMMIT',
    'release',
  ]);
  assert.ok(f.calls.filter((c) => c.sql).every((c) => c.client === 'tx'));
  assert.deepEqual(f.calls.find((c) => c.name === 'membership').params, ['qa-user', 'qa-space']);
  assert.ok(
    f.calls
      .filter((c) => c.params && c.name !== 'membership')
      .every((c) => c.params[0] === 'qa-space'),
  );
  f.calls.length = 0;
  assert.deepEqual(await repo.changesSince(3, 20, true), {
    head: 4,
    sourceHash: hash,
    cursor: 4,
    batches: [{ cursor: 4, changes: [row] }],
  });
  assert.deepEqual(f.names(), [
    'connect',
    readBegin,
    'membership',
    'workspace',
    'state',
    'feed',
    'COMMIT',
    'release',
  ]);
  await rejectsCode(repo.changesSince(5, 20), 'cursor-ahead-of-workspace');
});

test('scoped write keeps membership, workspace and state locks in order before record, receipt and cursor commit', async () => {
  const f = fixture();
  assert.deepEqual(await scoped(f).apply(operation), {
    cursor: 5,
    versions: [{ id: 'r', version: 2 }],
  });
  assert.deepEqual(f.names(), [
    'connect',
    writeBegin,
    'membership',
    'workspace',
    'state',
    'replay',
    'versions',
    'records-insert',
    'batch-insert',
    'cursor-update',
    'COMMIT',
    'release',
  ]);
  assert.match(f.calls.find((c) => c.name === 'membership').sql, /FOR SHARE OF m, u/);
  for (const name of ['workspace', 'state'])
    assert.match(f.calls.find((c) => c.name === name).sql, /FOR UPDATE/);
  const batch = f.calls.find((c) => c.name === 'batch-insert');
  assert.equal(batch.params[0], 'qa-space');
  assert.equal(batch.params[1], 5);
  assert.equal(batch.params[2], operation.operationId);
  assert.equal(batch.params[3], operationInput(operation).requestHash);
  assert.deepEqual(JSON.parse(batch.params[5]), [
    { ...row, version: 2, record: operation.changes[0].record },
  ]);
  assert.deepEqual(f.calls.find((c) => c.name === 'cursor-update').params, ['qa-space', 5, 1]);
});

test('replay, stale generation, and a failed cursor update never acknowledge an unsafe write', async () => {
  const replay = { cursor: 3, requestHash: operationInput(operation).requestHash, changes: [row] };
  const f = fixture({ replay });
  assert.deepEqual(await scoped(f).apply(operation), {
    cursor: 3,
    versions: [{ id: 'r', version: 1 }],
  });
  assert.deepEqual(f.names(), [
    'connect',
    writeBegin,
    'membership',
    'workspace',
    'state',
    'replay',
    'COMMIT',
    'release',
  ]);
  const stale = fixture({ replay });
  await rejectsCode(
    scoped(stale).apply({ ...operation, sourceHash: 'b'.repeat(64) }),
    'workspace-source-changed',
  );
  assert.deepEqual(stale.names(), [
    'connect',
    writeBegin,
    'membership',
    'workspace',
    'state',
    'ROLLBACK',
    'release',
  ]);
  const fail = fixture({ fail: 'cursor-update' });
  await assert.rejects(scoped(fail).apply(operation), /synthetic query failure/);
  assert.deepEqual(fail.names().slice(-4), [
    'batch-insert',
    'cursor-update',
    'ROLLBACK',
    'release',
  ]);
  assert.ok(!fail.names().includes('COMMIT'));
});

test('attachment read stays authorized/read-only; upload checks source before writing', async () => {
  const f = fixture({ role: 'viewer' });
  assert.deepEqual(await scoped(f).file(blobHash, 'thumbnail'), thumbnail);
  assert.deepEqual(f.names(), [
    'connect',
    readBegin,
    'membership',
    'workspace',
    'state',
    'blob',
    'COMMIT',
    'release',
  ]);
  const local = fixture();
  assert.deepEqual(await postgresRecordSync(local.pool).file(blobHash, 'raw'), bytes);
  assert.deepEqual(local.names(), ['workspace', 'state', 'blob']);
  const stale = fixture();
  await rejectsCode(
    scoped(stale).upload(blobHash, bytes, 'b'.repeat(64)),
    'workspace-source-changed',
  );
  assert.deepEqual(stale.names(), [
    'connect',
    writeBegin,
    'membership',
    'workspace',
    'state',
    'ROLLBACK',
    'release',
  ]);
  const valid = fixture();
  await scoped(valid).upload(blobHash, bytes, hash);
  assert.deepEqual(valid.names(), [
    'connect',
    writeBegin,
    'membership',
    'workspace',
    'state',
    'blob-insert',
    'COMMIT',
    'release',
  ]);
  assert.deepEqual(valid.calls.find((c) => c.name === 'blob-insert').params, [
    'qa-space',
    blobHash,
    bytes,
  ]);
});

test('local authority operations remain available only on the local facade and retries stay idempotent', async () => {
  const active = fixture();
  assert.deepEqual(await postgresRecordSync(active.pool).activate(2, hash), {
    mode: 'records',
    sourceHash: hash,
    revision: 2,
  });
  assert.deepEqual(active.names(), ['connect', 'BEGIN', 'workspace', 'state', 'COMMIT', 'release']);
  const rolled = fixture({
    workspace: { mode: 'legacy', revision: 3, rollbackCursor: 4, rollbackSource: hash },
  });
  assert.deepEqual(await postgresRecordSync(rolled.pool).rollback(4, hash), {
    mode: 'legacy',
    cursor: 4,
    revision: 3,
  });
  assert.deepEqual(rolled.names(), ['connect', 'BEGIN', 'workspace', 'COMMIT', 'release']);
  for (const key of ['stage', 'activate', 'rollback'])
    assert.equal(scoped(fixture())[key], undefined);
});
