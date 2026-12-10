import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteRecordCore } from '../src/native/sqlite-record-core.js';
import { decodeRow, encodeRow, maxRowBytes } from '../src/native/sqlite-row-codec.js';
import { createAttachmentRows } from '../src/native/sqlite-attachment-rows.js';
import { sha256 } from '../src/record-sync/file-transport.js';
import { openSqliteHarness } from './sqlite-harness.mjs';

const a = JSON.stringify(['server', 'a', 'work']);
const b = JSON.stringify(['server', 'b', 'work']);
const bytes = Uint8Array.from({ length: 300 * 1024 + 1 }, (_, i) => i % 251);
const body = Buffer.from(bytes).toString('base64');
const url = 'data:image/png;base64,' + body;
const row = {
  id: 'r',
  kind: 'floor',
  name: 'Original',
  background: url,
  attachments: [{ url: 'data:application/octet-stream;base64,' + body }],
  opaque: { marker: ['f', 'data:image/png;base64,', 'a'.repeat(64)], keep: undefined },
};
const snapshot = {
  cursor: 0,
  sourceHash: 'source',
  records: [{ id: 'r', position: 0, version: 1, record: row }],
};
function pathFor(t) {
  const dir = mkdtempSync(join(tmpdir(), 'simpul-attachment-rows-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return join(dir, 'test.sqlite');
}

test('large attachments survive record, draft and outbox reopen without inline copies', async (t) => {
  const path = pathFor(t);
  let driver = openSqliteHarness(path, a);
  let core = createSqliteRecordCore(driver);
  const other = createSqliteRecordCore(openSqliteHarness(path, b));
  try {
    await core.initialize(snapshot);
    assert.deepEqual((await core.view()).data, [row]);
    const revision = await core.writeDraft('editor', null, { base: row, draft: row });
    await core.mutate((rows) => rows.map((r) => ({ ...r, name: 'Local' })));
    const outbox = await core.prepare(0);
    const stored = [
      ...driver.snapshot().rows.map((r) => r.payload),
      driver.readDraft('draft-v1:editor'),
    ];
    for (const payload of stored) {
      assert.ok(Buffer.byteLength(payload) < 4096);
      assert.ok(!payload.includes(body));
    }
    assert.equal(driver.db.prepare('SELECT count(*) AS n FROM file_metadata').get().n, 1);
    assert.equal(await other.cachedFile(await sha256(bytes)), undefined);
    core.close();
    driver = openSqliteHarness(path, a);
    core = createSqliteRecordCore(driver);
    assert.deepEqual(await core.readDraft('editor'), {
      revision,
      value: { base: row, draft: row },
    });
    assert.deepEqual((await core.state()).outbox, outbox);
    assert.deepEqual((await core.view()).data, [{ ...row, name: 'Local' }]);
    await core.acknowledge(outbox.operationId, { cursor: 1 });
    assert.equal(
      await core.applyPage(0, {
        cursor: 1,
        head: 1,
        sourceHash: 'source',
        batches: [
          {
            cursor: 1,
            changes: [{ id: 'r', position: 0, version: 2, record: outbox.changes[0].record }],
          },
        ],
      }),
      true,
    );
    assert.equal((await core.view()).dirty, false);
    assert.deepEqual((await core.view()).data, [{ ...row, name: 'Local' }]);
  } finally {
    core.close();
    other.close();
  }
});

test('missing binary blocks reads and writes without overwriting metadata', async (t) => {
  const driver = openSqliteHarness(pathFor(t), a);
  const core = createSqliteRecordCore(driver);
  try {
    await core.initialize(snapshot);
    const revision = await core.writeDraft('editor', null, row);
    const before = driver.snapshot();
    const draft = driver.readDraft('draft-v1:editor');
    const hash = await sha256(bytes);
    driver.db.prepare('DELETE FROM file_chunks WHERE scope=? AND hash=? AND part=0').run(a, hash);
    await assert.rejects(core.view(), { code: 'sqlite-file-missing' });
    await assert.rejects(
      core.mutate((rows) => rows),
      { code: 'sqlite-file-missing' },
    );
    await assert.rejects(core.readDraft('editor'), { code: 'sqlite-file-missing' });
    await assert.rejects(core.discardDraft('editor', revision), { code: 'sqlite-file-missing' });
    assert.deepEqual(driver.snapshot(), before);
    assert.equal(driver.readDraft('draft-v1:editor'), draft);
    await core.cacheFile(hash, bytes);
    assert.deepEqual((await core.view()).data, [row]);
    assert.deepEqual(await core.readDraft('editor'), { revision, value: row });
  } finally {
    core.close();
  }
});

test('file failure blocks publication; row failure retains reusable orphan bytes', async (t) => {
  const driver = openSqliteHarness(pathFor(t), a);
  const core = createSqliteRecordCore(driver);
  try {
    const before = driver.snapshot();
    driver.db.exec(
      "CREATE TRIGGER fail_file BEFORE INSERT ON file_chunks BEGIN SELECT RAISE(ABORT,'file failure'); END",
    );
    await assert.rejects(core.initialize(snapshot), /file failure/);
    assert.deepEqual(driver.snapshot(), before);
    await assert.rejects(core.writeDraft('editor', null, row), /file failure/);
    assert.equal(driver.readDraft('draft-v1:editor'), null);
    driver.db.exec('DROP TRIGGER fail_file');
    driver.db.exec(
      "CREATE TRIGGER fail_row BEFORE INSERT ON record_rows BEGIN SELECT RAISE(ABORT,'row failure'); END",
    );
    await assert.rejects(core.initialize(snapshot), /row failure/);
    assert.deepEqual(driver.snapshot(), before);
    assert.deepEqual(await core.cachedFile(await sha256(bytes)), bytes);
    driver.db.exec('DROP TRIGGER fail_row');
    await core.initialize(snapshot);
    assert.deepEqual((await core.view()).data, [row]);
    assert.equal(driver.db.prepare('SELECT count(*) AS n FROM file_metadata').get().n, 1);
  } finally {
    core.close();
  }
});

test('old inline rows stay readable; oversized non-file data fails closed', async (t) => {
  const driver = openSqliteHarness(pathFor(t), a);
  const core = createSqliteRecordCore(driver);
  try {
    const small = {
      id: 's',
      kind: 'note',
      name: 'Inline',
      opaque: { url: 'data:image/png;base64,AQI', marker: ['f', 'prefix', 'hash'] },
    };
    const entry = { id: 's', position: 0, version: 1, record: small };
    const payload = encodeRow(entry);
    const change = { op: 'put', bucket: 'confirmed', key: 's', payload };
    assert.equal(driver.commit(null, [change]), true);
    assert.deepEqual((await core.view()).data, [small]);
    const before = driver.snapshot();
    await assert.rejects(core.writeDraft('editor', null, 'x'.repeat(maxRowBytes)), /size limit/);
    assert.equal(driver.readDraft('draft-v1:editor'), null);
    assert.deepEqual(driver.snapshot(), before);
    assert.equal(driver.db.prepare('SELECT count(*) AS n FROM file_metadata').get().n, 0);
  } finally {
    core.close();
  }
});

test('invalid packed row or late invalid reference is rejected before any binary read', async () => {
  let reads = 0;
  const cache = {
    cachedFile: async () => {
      reads++;
      return bytes;
    },
  };
  const rows = createAttachmentRows(cache);
  const hash = await sha256(bytes);
  const ref = ['f', 'data:image/png;base64,', hash];
  const invalid = [
    ['a', [ref, ['f', 'data:image/png;base64,', 'bad']]],
    ['a', [ref, ['unknown']]],
    [
      'o',
      [
        ['duplicate', ref],
        ['duplicate', ['v', null]],
      ],
    ],
    ['a', [ref], 'extra'],
  ];
  for (const packed of invalid) {
    await assert.rejects(rows.decode(JSON.stringify(packed)), /Invalid SQLite/);
    assert.equal(reads, 0);
  }
  assert.throws(() => decodeRow(JSON.stringify(ref)), /Invalid SQLite/);
  assert.deepEqual(await rows.decode(JSON.stringify(['a', [ref, ref]])), [url, url]);
  assert.equal(reads, 1);
});

test('competing record publication retains winner and unreferenced file for recovery', async (t) => {
  const path = pathFor(t);
  const driver = openSqliteHarness(path, a);
  const rival = createSqliteRecordCore(openSqliteHarness(path, a));
  const core = createSqliteRecordCore(driver);
  try {
    const plain = { id: 'r', kind: 'floor', name: 'Original' };
    await core.initialize({ ...snapshot, records: [{ ...snapshot.records[0], record: plain }] });
    const commit = driver.commit;
    let winning;
    driver.commit = async (...args) => {
      driver.commit = commit;
      await rival.mutate((records) => records.map((record) => ({ ...record, name: 'Winner' })));
      winning = driver.snapshot();
      return commit(...args);
    };
    const publication = core.mutate((records) => records.map((r) => ({ ...r, background: url })));
    await assert.rejects(publication, { code: 'sqlite-stale' });
    assert.deepEqual(driver.snapshot(), winning);
    assert.deepEqual((await core.view()).data, [{ ...plain, name: 'Winner' }]);
    assert.deepEqual(await core.cachedFile(await sha256(bytes)), bytes);
    await core.mutate((records) => records.map((record) => ({ ...record, background: url })));
    assert.deepEqual((await core.view()).data, [{ ...plain, name: 'Winner', background: url }]);
    assert.equal(driver.db.prepare('SELECT count(*) AS n FROM file_metadata').get().n, 1);
  } finally {
    core.close();
    rival.close();
  }
});
