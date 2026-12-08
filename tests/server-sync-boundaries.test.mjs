import assert from 'node:assert/strict';
import { test } from 'node:test';
import Fastify from 'fastify';
import { RecordSyncError, maxBatchSize } from '../server/record-sync.mjs';
import { RecordSyncError as InternalError } from '../server/record-sync/errors.mjs';
import { transaction } from '../server/record-sync/transaction.mjs';
import { planWrite } from '../server/record-sync/plan-write.mjs';
import { operationInput, acknowledgement } from '../server/record-sync/operation.mjs';
import { recordSyncRoutes } from '../server/record-sync-api.mjs';

function fakePool(failures = {}) {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (failures[sql]) throw failures[sql];
      return { rows: [] };
    },
    release(discard) { calls.push(['release', discard]); },
  };
  return { calls, client, pool: { async connect() {
    calls.push('connect');
    if (failures.connect) throw failures.connect;
    return client;
  } } };
}

test('transaction uses exactly one client, commits and releases on success', async () => {
  const { calls, client, pool } = fakePool();
  const result = await transaction(pool, async db => {
    assert.equal(db, client);
    await db.query('work');
    return 42;
  }, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  assert.equal(result, 42);
  assert.deepEqual(calls, ['connect', 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY', 'work', 'COMMIT', ['release', false]]);
});

test('transaction rolls back on work, begin or commit failure without replacing the original error', async () => {
  for (const phase of ['BEGIN', 'work', 'COMMIT']) {
    const failure = new Error(phase);
    const { calls, pool } = fakePool({ [phase]: failure });
    await assert.rejects(transaction(pool, db => db.query('work')), error => error === failure);
    assert.deepEqual(calls.slice(-2), ['ROLLBACK', ['release', false]]);
  }
});

test('transaction discards a client if rollback fails and never releases an unacquired client', async () => {
  const primary = new Error('work');
  const { calls, pool } = fakePool({ work: primary, ROLLBACK: new Error('rollback') });
  await assert.rejects(transaction(pool, db => db.query('work')), error => error === primary);
  assert.deepEqual(calls, ['connect', 'BEGIN', 'work', 'ROLLBACK', ['release', true]]);
  const failed = fakePool({ connect: primary });
  await assert.rejects(transaction(failed.pool, () => assert.fail('must not run')), error => error === primary);
  assert.deepEqual(failed.calls, ['connect']);
});

const note = id => ({ id, kind: 'note', name: 'Synthetic note', legacy: { untouched: [0, false, null] } });
const change = (id, expectedVersion, record = note(id)) => ({ id, expectedVersion, record, files: [] });

test('write plan preserves old positions, advances versions, allocates new positions in request order', () => {
  const rows = [{ id: 'a', version: 3, position: 2, deleted: false }, { id: 'b', version: 4, position: 7, deleted: true }];
  const prepared = [change('new', null), change('a', 3, null), change('b', 4), change('last', null)];
  const state = { nextPosition: 8, cursor: 10 };
  const before = structuredClone({ rows, prepared, state });
  const result = planWrite(rows, prepared, state);
  assert.deepEqual(result.entries.map(({id, version, position}) => [id, version, position]),
    [['new', 1, 8], ['a', 4, 2], ['b', 5, 7], ['last', 1, 9]]);
  assert.equal(result.entries[1].record, null);
  assert.equal(result.nextPosition, 10);
  assert.deepEqual({ rows, prepared, state }, before);
  assert.deepEqual(acknowledgement(11, result.entries), {
    cursor: 11, versions: [{ id: 'new', version: 1 }, { id: 'a', version: 4 }, { id: 'b', version: 5 }, { id: 'last', version: 1 }],
  });
});

test('all conflicts are returned in request order and no write plan is produced', () => {
  const rows = [{ id: 'a', version: 3, position: 0, deleted: false }, { id: 'b', version: 2, position: 1, deleted: true }];
  assert.throws(() => planWrite(rows, [change('a', 1), change('new', 1), change('b', 2, null)], { nextPosition: 2 }),
    error => error instanceof RecordSyncError && error.statusCode === 409 &&
      assert.deepEqual(error.detail, { error: 'record-version-conflict', conflicts: [
        { id: 'a', version: 3, deleted: false }, { id: 'new', version: null, deleted: false }, { id: 'b', version: 2, deleted: true },
      ] }) === undefined);
});

test('operation validation preserves request fingerprint, unknown fields and file bytes without mutating input', () => {
  const record = { ...note('a'), attachments: [{ name: 'qa.txt', url: 'data:text/plain;base64,YQ==' }] };
  const operation = { operationId: 'qa-operation', changes: [change('a', null, record)] };
  const before = structuredClone(operation);
  const result = operationInput(operation);
  assert.equal(result.requestBytes, Buffer.byteLength(JSON.stringify(operation.changes)));
  assert.match(result.requestHash, /^[a-f0-9]{64}$/);
  assert.equal(result.requestHash, operationInput(before).requestHash);
  assert.deepEqual(result.ids, ['a']);
  assert.deepEqual(result.prepared[0].record.legacy, record.legacy);
  assert.equal(result.prepared[0].record.attachments[0].url, undefined);
  assert.equal(result.blobs.get(result.prepared[0].files[0].hash), 'YQ==');
  assert.deepEqual(operation, before);
  for (const invalid of [
    { operationId: '', changes: operation.changes },
    { operationId: 'x', changes: [] },
    { operationId: 'x', changes: [change('a', null), change('a', null)] },
    { operationId: 'x', changes: [change('a', null, null)] },
    { operationId: 'x', changes: [change('a', 2147483648)] },
    { operationId: 'x', changes: [change('a', 1, note('other'))] },
    { operationId: 'x', changes: Array.from({ length: maxBatchSize + 1 }, (_, i) => change(String(i), null)) },
  ]) assert.throws(() => operationInput(invalid), RecordSyncError);
});

test('HTTP boundary uses the same error identity and preserves accepted payload metadata', async () => {
  assert.equal(RecordSyncError, InternalError);
  const received = [];
  const app = Fastify();
  await app.register(recordSyncRoutes, { repository: {
    async apply(body) {
      received.push(body);
      if (body.operationId === 'conflict') throw new InternalError(409, 'record-version-conflict', { conflicts: [{ id: 'a', version: 2, deleted: false }] });
      return { cursor: 1, versions: [{ id: 'a', version: 1 }] };
    },
    async changesSince(after, limit, split) { return { after, limit, split }; },
  } });
  try {
    const post = payload => app.inject({ method: 'POST', url: '/api/records/operations', payload });
    const payload = { operationId: 'ok', changes: [change('a', null)] };
    const success = await post(payload);
    assert.equal(success.statusCode, 200);
    assert.equal(success.headers['cache-control'], 'no-store');
    assert.deepEqual(received[0], payload);
    const conflict = await post({ ...payload, operationId: 'conflict' });
    assert.equal(conflict.statusCode, 409);
    assert.deepEqual(conflict.json(), { error: 'record-version-conflict', conflicts: [{ id: 'a', version: 2, deleted: false }] });
    assert.equal((await post({ operationId: 'invalid', changes: [] })).statusCode, 400);
    assert.equal(received.length, 2);
    assert.deepEqual((await app.inject('/api/records/changes?after=0&files=separate')).json(), { after: 0, limit: 20, split: true });
  } finally { await app.close(); }
});
