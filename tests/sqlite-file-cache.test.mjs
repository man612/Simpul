import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteRecordCore } from '../src/native/sqlite-record-core.js';
import { createSqliteSession } from '../src/native/sqlite-session.js';
import { encodeRow } from '../src/native/sqlite-row-codec.js';
import { reconstructEntries, sha256 } from '../src/record-sync/file-transport.js';
import { rawFileByteLimit } from '../shared/contracts/record-sync.js';
import { openSqliteHarness } from './sqlite-harness.mjs';

const a = JSON.stringify(['server', 'a', 'work']),
  b = JSON.stringify(['server', 'b', 'work']);
const chunk = 64 * 1024;
const payload = (size) =>
  Uint8Array.from({ length: size }, (_, i) => (i * 13 + (i >>> 16) * 17) % 256);
function pathFor(t) {
  const dir = mkdtempSync(join(tmpdir(), 'simpul-native-files-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return join(dir, 'cache.sqlite');
}
function gate() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

test('additive v2 to v3 preserves original record token, record bytes and draft bytes', async (t) => {
  const path = pathFor(t);
  const sql = JSON.parse(
    readFileSync(
      new URL('../android/app/src/main/assets/simpul-record-sql-v2.json', import.meta.url),
      'utf8',
    ),
  );
  const db = new DatabaseSync(path);
  const row = encodeRow({
    id: 'r',
    record: { id: 'r', kind: 'note', name: 'Original' },
    version: 1,
    position: 0,
  });
  const draft = encodeRow({ revision: 'original-draft', value: { name: 'Unsaved' } });
  try {
    for (const query of sql.schema) db.exec(query);
    db.prepare(sql.put).run(a, 'confirmed', 'r', row);
    db.prepare(sql.setToken).run(a, 'original-token');
    db.prepare(sql.draftPut).run(a, 'draft-v1:r', draft);
    db.exec('PRAGMA user_version=2');
  } finally {
    db.close();
  }
  const driver = openSqliteHarness(path, a),
    core = createSqliteRecordCore(driver);
  try {
    assert.equal(driver.db.prepare('PRAGMA user_version').get().user_version, 3);
    const before = driver.snapshot();
    assert.deepEqual(before, {
      token: 'original-token',
      rows: [{ bucket: 'confirmed', key: 'r', payload: row }],
    });
    const bytes = payload(chunk + 1),
      hash = await sha256(bytes);
    await core.cacheFile(hash, bytes);
    assert.deepEqual(await core.cachedFile(hash), bytes);
    assert.deepEqual(driver.snapshot(), before);
    assert.equal(driver.readDraft('draft-v1:r'), draft);
  } finally {
    core.close();
  }
});

test('native cache supports empty, chunk edges and exact existing file ceiling; reopen and account isolation', async (t) => {
  const path = pathFor(t);
  let driver = openSqliteHarness(path, a),
    core = createSqliteRecordCore(driver);
  const other = createSqliteRecordCore(openSqliteHarness(path, b));
  try {
    for (const size of [0, chunk - 1, chunk, chunk + 1, 3 * 1024 * 1024 + 3, rawFileByteLimit]) {
      const bytes = payload(size),
        hash = await sha256(bytes);
      assert.equal(await core.cachedFile(hash), undefined);
      await core.cacheFile(hash, bytes);
      assert.equal(
        driver.db
          .prepare('SELECT count(*) AS n FROM file_chunks WHERE scope=? AND hash=?')
          .get(a, hash).n,
        Math.ceil(size / chunk),
      );
      assert.equal(await other.cachedFile(hash), undefined);
      // healthy re-insert is idempotent even if a trigger would reject a write
      driver.db.exec(
        "CREATE TRIGGER no_rewrite BEFORE INSERT ON file_chunks BEGIN SELECT RAISE(ABORT,'must not rewrite'); END",
      );
      await core.cacheFile(hash, bytes);
      driver.db.exec('DROP TRIGGER no_rewrite');
      core.close();
      driver = openSqliteHarness(path, a);
      core = createSqliteRecordCore(driver);
      assert.deepEqual(await core.cachedFile(hash), bytes);
    }
    const hash = await sha256(Uint8Array.of(1));
    await assert.rejects(core.cacheFile(hash, new Uint8Array(rawFileByteLimit + 1)), /size/);
    assert.equal(await core.cachedFile(hash), undefined);
  } finally {
    core.close();
    other.close();
  }
});

test('corrupt or missing chunk is a cache miss; wrong checksum or mid-transaction failure preserves prior bytes', async (t) => {
  const path = pathFor(t),
    driver = openSqliteHarness(path, a),
    core = createSqliteRecordCore(driver);
  try {
    const bytes = payload(chunk * 2 + 3),
      hash = await sha256(bytes);
    await core.cacheFile(hash, bytes);
    const before = () =>
      driver.db
        .prepare('SELECT part,payload FROM file_chunks WHERE scope=? AND hash=? ORDER BY part')
        .all(a, hash);
    driver.db
      .prepare('UPDATE file_chunks SET payload=? WHERE scope=? AND hash=? AND part=0')
      .run(new Uint8Array(chunk), a, hash);
    const corrupt = before();
    assert.equal(await core.cachedFile(hash), undefined);
    await assert.rejects(core.cacheFile(hash, Uint8Array.of(1)), /checksum/);
    assert.deepEqual(before(), corrupt);
    driver.db.exec(
      "CREATE TRIGGER fail_chunk BEFORE INSERT ON file_chunks WHEN NEW.part=1 BEGIN SELECT RAISE(ABORT,'injected chunk failure'); END",
    );
    await assert.rejects(core.cacheFile(hash, bytes), /injected chunk failure/);
    assert.deepEqual(before(), corrupt);
    assert.equal(await core.cachedFile(hash), undefined);
    driver.db.exec('DROP TRIGGER fail_chunk');
    await core.cacheFile(hash, bytes);
    assert.deepEqual(await core.cachedFile(hash), bytes);
    driver.db.prepare('DELETE FROM file_chunks WHERE scope=? AND hash=? AND part=1').run(a, hash);
    assert.equal(await core.cachedFile(hash), undefined);
    await core.cacheFile(hash, bytes);
    assert.deepEqual(await core.cachedFile(hash), bytes);
    await assert.rejects(core.cachedFile('../outside'), /hash/);
    await assert.rejects(core.cacheFile(hash, {}), /size/);
  } finally {
    core.close();
  }
});

test('existing reconstruction uses native cache; no duplicate remote read; repaired file verified', async (t) => {
  const core = createSqliteRecordCore(openSqliteHarness(pathFor(t), a));
  try {
    const bytes = Uint8Array.of(1, 2, 3),
      hash = await sha256(bytes);
    const rows = ['r', 's'].map((id) => ({
      id,
      record: { id, kind: 'floor', name: id },
      files: [{ field: 'background', hash, prefix: 'data:image/png;base64,' }],
    }));
    let reads = 0;
    const get = () => {
      reads++;
      return bytes;
    };
    const first = await reconstructEntries(rows, core, get);
    assert.equal(reads, 1);
    assert.ok(first.every((r) => r.record.background === 'data:image/png;base64,AQID'));
    assert.deepEqual(
      await reconstructEntries(rows, core, () => assert.fail('duplicate download')),
      first,
    );
  } finally {
    core.close();
  }
});

test('closed native session denies delayed attachment result and keeps cache in original account', async (t) => {
  const path = pathFor(t),
    driver = openSqliteHarness(path, a),
    core = createSqliteRecordCore(driver);
  const bytes = payload(chunk + 7),
    hash = await sha256(bytes);
  await core.cacheFile(hash, bytes);
  const entered = gate(),
    release = gate(),
    read = driver.readFile;
  driver.readFile = async (key) => {
    const value = read(key);
    entered.resolve();
    await release.promise;
    return value;
  };
  const session = createSqliteSession(driver);
  const job = session.cachedFile(hash),
    rejected = assert.rejects(job, { name: 'AbortError' });
  await entered.promise;
  const closing = session.close();
  assert.throws(() => session.cacheFile(hash, bytes), { name: 'AbortError' });
  release.resolve();
  await rejected;
  await closing;
  const fresh = createSqliteSession(openSqliteHarness(path, a)),
    other = createSqliteSession(openSqliteHarness(path, b));
  try {
    assert.deepEqual(await fresh.cachedFile(hash), bytes);
    assert.equal(await other.cachedFile(hash), undefined);
  } finally {
    await fresh.close();
    await other.close();
  }
});
