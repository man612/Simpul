import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeRow, decodeRow, maxRowBytes } from '../src/native/sqlite-row-codec.js';
import { createSqliteRecordCore } from '../src/native/sqlite-record-core.js';
import { openSqliteHarness } from './sqlite-harness.mjs';
const scope = JSON.stringify(['server', 'account', 'work']);
const other = JSON.stringify(['server', 'other', 'work']);
const row = (name = 'Original') => ({
  id: 'a',
  kind: 'note',
  name,
  opaque: { unknown: [null, 0, false], secret: 'not credentials' },
});
const snapshot = {
  cursor: 0,
  sourceHash: 'synthetic-source',
  records: [{ id: 'a', position: 0, version: 1, record: row() }],
};
const feed = (after, record) => ({
  sourceHash: snapshot.sourceHash,
  head: after + 1,
  cursor: after + 1,
  batches: [{ cursor: after + 1, changes: [{ id: 'a', position: 0, version: after + 2, record }] }],
});
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'simpul-sqlite-'));
  const path = join(dir, 'test.sqlite');
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return path;
}
test('SQLite payload codec round trips undefined conflict fields and opaque keys, rejects unsupported/oversize values', () => {
  const input = {
    ...row(),
    missing: undefined,
    conflict: { fields: { x: { local: undefined, remote: null } } },
    array: [undefined, null, false, 0],
    danger: JSON.parse('{"__proto__":{"safe":true},"constructor":null}'),
  };
  assert.deepEqual(decodeRow(encodeRow(input)), input);
  for (const value of [
    NaN,
    Infinity,
    -0,
    new Date(),
    new Uint8Array(2),
    Array(2),
    1n,
    () => {},
    'x'.repeat(maxRowBytes),
  ])
    assert.throws(() => encodeRow(value));
  assert.throws(() => decodeRow('["o",[["id",["v","x"]],["id",["v","y"]]]]'));
});
test('real SQLite file restart replays original outbox, preserves newer edit and isolates other account', async (t) => {
  const path = setup(t);
  let store = createSqliteRecordCore(openSqliteHarness(path, scope));
  const b = createSqliteRecordCore(openSqliteHarness(path, other));
  try {
    await store.initialize(snapshot);
    await b.initialize({
      ...snapshot,
      records: [{ ...snapshot.records[0], record: row('Account B') }],
    });
    await store.mutate((rows) => rows.map((r) => ({ ...r, name: 'Sent' })));
    const sent = await store.prepare(0);
    assert.ok(sent.operationId);
    await store.mutate((rows) => rows.map((r) => ({ ...r, name: 'Newer local' })));
    store.close();
    store = createSqliteRecordCore(openSqliteHarness(path, scope));
    assert.deepEqual((await store.state()).outbox, sent);
    assert.equal((await store.view()).data[0].name, 'Newer local');
    await store.acknowledge(sent.operationId, { cursor: 1 });
    assert.equal(await store.applyPage(0, feed(0, sent.changes[0].record)), true);
    assert.equal((await store.state()).outbox, null);
    assert.equal((await store.view()).data[0].name, 'Newer local');
    assert.equal((await store.view()).dirty, true);
    const next = await store.prepare(1);
    assert.notEqual(next.operationId, sent.operationId);
    assert.equal(next.changes[0].expectedVersion, 2);
    assert.equal(await store.freezeRollback(snapshot.sourceHash), 'blocked');
    assert.deepEqual((await b.view()).data, [row('Account B')]);
    assert.equal((await b.state()).cursor, 0);
  } finally {
    store.close();
    b.close();
  }
});
test('real SQLite conflict preserves deleted field sentinel and allows explicit resolution after reopen', async (t) => {
  const path = setup(t);
  let store = createSqliteRecordCore(openSqliteHarness(path, scope));
  try {
    const base = { ...row(), notes: 'base' };
    await store.initialize({ ...snapshot, records: [{ ...snapshot.records[0], record: base }] });
    await store.mutate((rows) => rows.map(({ notes, ...record }) => record));
    await store.applyPage(0, feed(0, { ...base, notes: 'remote' }));
    store.close();
    store = createSqliteRecordCore(openSqliteHarness(path, scope));
    const conflict = (await store.view()).conflicts[0];
    assert.ok(Object.hasOwn(conflict.fields.notes, 'local'));
    assert.equal(conflict.fields.notes.local, undefined);
    assert.equal(conflict.fields.notes.remote, 'remote');
    await store.resolve('a', 'local');
    assert.equal(Object.hasOwn((await store.view()).data[0], 'notes'), false);
    assert.equal((await store.view()).conflicts.length, 0);
    assert.equal((await store.prepare(1)).changes[0].expectedVersion, 2);
  } finally {
    store.close();
  }
});
test('stale snapshot CAS does not rerun mutation; real SQL failure rolls back rows and token; oversize stays unchanged', async (t) => {
  const path = setup(t);
  const driver = openSqliteHarness(path, scope),
    competitor = openSqliteHarness(path, scope);
  const store = createSqliteRecordCore(driver),
    rival = createSqliteRecordCore(competitor);
  try {
    await store.initialize(snapshot);
    const originalCommit = driver.commit;
    let called = 0;
    driver.commit = async (token, changes) => {
      driver.commit = originalCommit;
      await rival.mutate((rows) => rows.map((r) => ({ ...r, name: 'Winner' })));
      return originalCommit(token, changes);
    };
    await assert.rejects(
      store.mutate((rows) => {
        called++;
        return rows.map((r) => ({ ...r, name: 'Stale' }));
      }),
      { code: 'sqlite-stale' },
    );
    assert.equal(called, 1);
    const before = driver.snapshot();
    assert.equal((await store.view()).data[0].name, 'Winner');
    driver.db.exec(
      "CREATE TRIGGER fail_state BEFORE INSERT ON record_rows WHEN NEW.bucket='meta' BEGIN SELECT RAISE(ABORT,'injected failure'); END",
    );
    await assert.rejects(
      store.mutate((rows) => rows.map((r) => ({ ...r, name: 'Must rollback' }))),
      /injected failure/,
    );
    assert.deepEqual(driver.snapshot(), before);
    driver.db.exec('DROP TRIGGER fail_state');
    await assert.rejects(
      store.mutate((rows) => rows.map((r) => ({ ...r, notes: 'x'.repeat(maxRowBytes) }))),
      /size limit/,
    );
    assert.deepEqual(driver.snapshot(), before);
    await store.mutate((rows) => rows.map((r) => ({ ...r, name: 'Retry' })));
    assert.equal((await store.view()).data[0].name, 'Retry');
  } finally {
    store.close();
    rival.close();
  }
});
test('SQLite source fence, invalid feed, retired state and schema mismatch fail closed', async (t) => {
  const path = setup(t),
    driver = openSqliteHarness(path, scope),
    store = createSqliteRecordCore(driver);
  try {
    await store.initialize(snapshot);
    const before = driver.snapshot();
    await assert.rejects(store.applyPage(0, { ...feed(0, row()), sourceHash: 'wrong' }), /Sumber/);
    await assert.rejects(
      store.applyPage(0, {
        ...feed(0, row()),
        batches: [{ cursor: 1, changes: [{ id: 'a', position: 0, version: 4, record: row() }] }],
      }),
      /Versi/,
    );
    assert.deepEqual(driver.snapshot(), before);
    assert.equal(await store.freezeRollback(snapshot.sourceHash), 'reconciled');
    await assert.rejects(
      store.mutate((rows) => rows),
      /belum siap/,
    );
    driver.db.exec('PRAGMA user_version=2');
    assert.throws(() => openSqliteHarness(path, scope), /Unsupported/);
  } finally {
    store.close();
  }
});
