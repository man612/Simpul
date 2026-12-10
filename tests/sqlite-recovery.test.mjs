import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteRecordCore } from '../src/native/sqlite-record-core.js';
import { sha256 } from '../src/record-sync/file-transport.js';
import { openSqliteHarness } from './sqlite-harness.mjs';
import { auditRecovery, createRecoverySnapshot } from './sqlite-recovery-harness.mjs';

const a = JSON.stringify(['server', 'a', 'work']);
const b = JSON.stringify(['server', 'b', 'work']);
const bytes = Uint8Array.from({ length: 300 * 1024 + 1 }, (_, i) => i % 251);
const url = 'data:image/png;base64,' + Buffer.from(bytes).toString('base64');
const record = { id: 'r', kind: 'floor', name: 'Original', opaque: { keep: undefined } };
const snapshot = {
  cursor: 0,
  sourceHash: 'source',
  records: [{ id: 'r', version: 1, position: 0, record }],
};

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'simpul-recovery-'));
  t.after(() =>
    rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }),
  );
  return { directory, path: join(directory, 'active.sqlite') };
}

test('WAL backup reopens offline work, exact files, drafts and replay identity', async (t) => {
  const { directory, path } = fixture(t);
  const driver = openSqliteHarness(path, a);
  const core = createSqliteRecordCore(driver);
  const rival = createSqliteRecordCore(openSqliteHarness(path, b));
  try {
    driver.db.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0');
    await core.initialize(snapshot);
    await rival.initialize(snapshot);
    const local = { ...record, background: url };
    await core.mutate(() => [local]);
    const outbox = await core.prepare(0);
    const draft = await core.writeDraft('editor', null, { value: local });
    const removed = await core.writeDraft('removed', null, record);
    const marker = await core.discardDraft('removed', removed);
    const hash = await sha256(bytes);
    const before = driver.snapshot();
    const copy = createRecoverySnapshot(driver.db, directory, [a, b]);
    assert.equal(copy.report.scopes, 2);
    assert.equal(copy.report.files, 1);
    assert.equal(copy.report.drafts, 2);
    assert.ok(copy.report.references >= 3);
    await core.mutate(() => [{ ...local, name: 'Newer on active' }]);
    const restoredDriver = openSqliteHarness(copy.path, a);
    const restored = createSqliteRecordCore(restoredDriver);
    const other = createSqliteRecordCore(openSqliteHarness(copy.path, b));
    try {
      assert.deepEqual(restoredDriver.snapshot(), before);
      assert.deepEqual((await restored.view()).data, [local]);
      assert.deepEqual((await restored.state()).outbox, outbox);
      assert.deepEqual(await restored.readDraft('editor'), {
        revision: draft,
        value: { value: local },
      });
      assert.deepEqual(await restored.readDraft('removed'), { revision: marker, deleted: true });
      assert.deepEqual(await restored.cachedFile(hash), bytes);
      assert.deepEqual((await other.view()).data, [record]);
      assert.equal(await other.cachedFile(hash), undefined);
      await restored.acknowledge(outbox.operationId, { cursor: 1 });
      const page = {
        cursor: 1,
        head: 1,
        sourceHash: 'source',
        batches: [{ cursor: 1, changes: [{ id: 'r', version: 2, position: 0, record: local }] }],
      };
      assert.equal(await restored.applyPage(0, page), true);
      assert.equal((await restored.view()).dirty, false);
      assert.equal((await core.view()).data[0].name, 'Newer on active');
      assert.deepEqual((await core.state()).outbox, outbox);
    } finally {
      restored.close();
      other.close();
    }
  } finally {
    core.close();
    rival.close();
  }
});

test('missing or corrupt required files refuse backup despite valid SQLite pages', async (t) => {
  const { directory, path } = fixture(t);
  const driver = openSqliteHarness(path, a);
  const core = createSqliteRecordCore(driver);
  try {
    await core.initialize(snapshot);
    await core.writeDraft('editor', null, url);
    const hash = await sha256(bytes);
    const before = driver.snapshot();
    const files = readdirSync(directory);
    driver.db.prepare('DELETE FROM file_chunks WHERE scope=? AND hash=? AND part=0').run(a, hash);
    assert.throws(() => createRecoverySnapshot(driver.db, directory, [a]), /Recovery file/);
    assert.deepEqual(readdirSync(directory), files);
    await core.cacheFile(hash, bytes);
    driver.db
      .prepare(
        'UPDATE file_chunks SET payload=zeroblob(length(payload)) WHERE scope=? AND hash=? AND part=0',
      )
      .run(a, hash);
    assert.throws(() => createRecoverySnapshot(driver.db, directory, [a]), /checksum mismatch/);
    await core.cacheFile(hash, bytes);
    driver.db.prepare('DELETE FROM file_metadata WHERE scope=? AND hash=?').run(a, hash);
    assert.throws(
      () => createRecoverySnapshot(driver.db, directory, [a]),
      /Missing recovery attachment/,
    );
    assert.deepEqual(driver.snapshot(), before);
    assert.deepEqual(readdirSync(directory), files);
  } finally {
    core.close();
  }
});

test('scope mismatch, unknown schema and malformed packed rows fail without replacing source', async (t) => {
  const { directory, path } = fixture(t);
  const driver = openSqliteHarness(path, a);
  const core = createSqliteRecordCore(driver);
  try {
    await core.initialize(snapshot);
    const before = driver.snapshot();
    const files = readdirSync(directory);
    assert.throws(() => createRecoverySnapshot(driver.db, directory, [b]), /scope mismatch/);
    const copy = createRecoverySnapshot(driver.db, directory, [a]);
    const staging = openSqliteHarness(copy.path, a);
    try {
      staging.db.exec('PRAGMA user_version=99');
      assert.throws(() => auditRecovery(copy.path, [a]), /Unsupported recovery schema/);
      staging.db.exec('PRAGMA user_version=3');
      staging.db
        .prepare('UPDATE record_rows SET payload=? WHERE bucket=?')
        .run('["bad"]', 'confirmed');
      assert.throws(() => auditRecovery(copy.path, [a]), /Invalid SQLite/);
    } finally {
      staging.close();
    }
    assert.deepEqual(driver.snapshot(), before);
    assert.ok(readdirSync(directory).length > files.length);
  } finally {
    core.close();
  }
});

test('failed snapshot creation inside transaction leaves no published backup', async (t) => {
  const { directory, path } = fixture(t);
  const driver = openSqliteHarness(path, a);
  try {
    const files = readdirSync(directory);
    driver.db.exec('BEGIN');
    try {
      assert.throws(() => createRecoverySnapshot(driver.db, directory, []), /transaction/i);
    } finally {
      driver.db.exec('ROLLBACK');
    }
    assert.deepEqual(readdirSync(directory), files);
    assert.equal(driver.snapshot().token, null);
  } finally {
    driver.close();
  }
});
