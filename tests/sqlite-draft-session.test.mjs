import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteRecordCore } from '../src/native/sqlite-record-core.js';
import { createSqliteSession } from '../src/native/sqlite-session.js';
import { encodeRow, maxRowBytes } from '../src/native/sqlite-row-codec.js';
import { openSqliteHarness } from './sqlite-harness.mjs';

const a = JSON.stringify(['server', 'a', 'work']),
  b = JSON.stringify(['server', 'b', 'work']);
const row = { id: 'r', kind: 'note', name: 'Original', opaque: { keep: [0, false, null] } };
const snapshot = {
  cursor: 0,
  sourceHash: 'source',
  records: [{ id: 'r', position: 0, version: 1, record: row }],
};
function pathFor(t) {
  const dir = mkdtempSync(join(tmpdir(), 'simpul-native-drafts-'));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return join(dir, 'test.sqlite');
}
function gate() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

test('additive v1 to v2 rehearsal migration preserves record bytes and token, creates isolated draft table', async (t) => {
  const path = pathFor(t);
  const v1 = JSON.parse(
    readFileSync(
      new URL('../android/app/src/main/assets/simpul-record-sql-v1.json', import.meta.url),
      'utf8',
    ),
  );
  const raw = new DatabaseSync(path);
  const payload = encodeRow(snapshot.records[0]);
  try {
    for (const sql of v1.schema) raw.exec(sql);
    raw.prepare(v1.put).run(a, 'confirmed', 'r', payload);
    raw.prepare(v1.setToken).run(a, 'original-token');
    raw.exec('PRAGMA user_version=1');
  } finally {
    raw.close();
  }
  const driver = openSqliteHarness(path, a);
  const core = createSqliteRecordCore(driver);
  try {
    assert.equal(driver.db.prepare('PRAGMA user_version').get().user_version, 3);
    const before = driver.snapshot();
    assert.deepEqual(before, {
      token: 'original-token',
      rows: [{ bucket: 'confirmed', key: 'r', payload }],
    });
    assert.equal(await core.readDraft('r'), null);
    const revision = await core.writeDraft('r', null, {
      base: row,
      draft: { ...row, name: 'Unsaved' },
    });
    assert.ok(revision);
    assert.deepEqual(driver.snapshot(), before);
    assert.equal((await core.readDraft('r')).value.draft.name, 'Unsaved');
  } finally {
    core.close();
  }
});

test('native draft revision, deletion marker, account isolation and record token survive SQLite reopen', async (t) => {
  const path = pathFor(t);
  let driver = openSqliteHarness(path, a),
    core = createSqliteRecordCore(driver);
  const other = createSqliteRecordCore(openSqliteHarness(path, b));
  try {
    await core.initialize(snapshot);
    const before = driver.snapshot();
    const initial = await core.writeDraft('same-key', null, {
      notes: undefined,
      opaque: [null, false, 0],
    });
    const otherRevision = await other.writeDraft('same-key', null, 'other account');
    assert.deepEqual(driver.snapshot(), before);
    core.close();
    driver = openSqliteHarness(path, a);
    core = createSqliteRecordCore(driver);
    assert.deepEqual(await core.readDraft('same-key'), {
      revision: initial,
      value: { notes: undefined, opaque: [null, false, 0] },
    });
    const deleted = await core.discardDraft('same-key', initial);
    assert.deepEqual(await core.readDraft('same-key'), { revision: deleted, deleted: true });
    assert.equal(await core.discardDraft('same-key', deleted), deleted);
    for (const stale of [null, initial])
      await assert.rejects(core.writeDraft('same-key', stale, 'old'), { code: 'draft-conflict' });
    const next = await core.writeDraft('same-key', deleted, 'new');
    assert.notEqual(next, deleted);
    assert.deepEqual(await other.readDraft('same-key'), {
      revision: otherRevision,
      value: 'other account',
    });
    assert.deepEqual(driver.snapshot(), before);
  } finally {
    core.close();
    other.close();
  }
});

test('native draft CAS rejects concurrent same-key mutation but independent draft and record commits coexist', async (t) => {
  const path = pathFor(t),
    driver = openSqliteHarness(path, a),
    rivalDriver = openSqliteHarness(path, a);
  const core = createSqliteRecordCore(driver),
    rival = createSqliteRecordCore(rivalDriver);
  try {
    await core.initialize(snapshot);
    const initial = await core.writeDraft('r', null, 'old');
    const before = driver.snapshot();
    const commit = driver.commitDraft;
    driver.commitDraft = async (...args) => {
      driver.commitDraft = commit;
      await rival.writeDraft('r', initial, 'winner');
      return commit(...args);
    };
    await assert.rejects(core.writeDraft('r', initial, 'stale'), { code: 'draft-conflict' });
    const winner = await core.readDraft('r');
    assert.equal(winner.value, 'winner');
    assert.deepEqual(driver.snapshot(), before);
    const recordCommit = driver.commit;
    driver.commit = async (...args) => {
      driver.commit = recordCommit;
      await rival.writeDraft('r', winner.revision, 'later draft');
      return recordCommit(...args);
    };
    await core.mutate((rows) => rows.map((r) => ({ ...r, name: 'Committed record' })));
    assert.equal((await core.view()).data[0].name, 'Committed record');
    assert.equal((await core.readDraft('r')).value, 'later draft');
  } finally {
    core.close();
    rival.close();
  }
});

test('draft SQL failure, corrupt metadata and oversized payload leave prior bytes unchanged', async (t) => {
  const driver = openSqliteHarness(pathFor(t), a),
    core = createSqliteRecordCore(driver);
  try {
    const revision = await core.writeDraft('r', null, 'saved');
    const before = driver.readDraft('draft-v1:r');
    driver.db.exec(
      "CREATE TRIGGER fail_draft BEFORE INSERT ON draft_rows BEGIN SELECT RAISE(ABORT,'injected draft failure'); END",
    );
    await assert.rejects(core.writeDraft('r', revision, 'new'), /injected draft failure/);
    assert.equal(driver.readDraft('draft-v1:r'), before);
    driver.db.exec('DROP TRIGGER fail_draft');
    await assert.rejects(core.writeDraft('r', revision, 'x'.repeat(maxRowBytes)), /size limit/);
    assert.equal(driver.readDraft('draft-v1:r'), before);
    driver.db
      .prepare('UPDATE draft_rows SET payload=? WHERE scope=? AND draft_key=?')
      .run('["u"]', a, 'draft-v1:r');
    await assert.rejects(core.readDraft('r'), { code: 'draft-corrupt' });
    await assert.rejects(core.writeDraft('r', null, 'overwrite'), { code: 'draft-corrupt' });
    assert.equal(driver.readDraft('draft-v1:r'), '["u"]');
  } finally {
    core.close();
  }
});

test('closing during draft read blocks later commit and rejects old result; new session recovers prior draft', async (t) => {
  const path = pathFor(t),
    driver = openSqliteHarness(path, a);
  const initialCore = createSqliteRecordCore(driver);
  const revision = await initialCore.writeDraft('r', null, 'saved');
  const entered = gate(),
    release = gate();
  const read = driver.readDraft;
  driver.readDraft = async (...args) => {
    const value = read(...args);
    entered.resolve();
    await release.promise;
    return value;
  };
  const commit = driver.commitDraft;
  let commits = 0;
  driver.commitDraft = (...args) => {
    commits++;
    return commit(...args);
  };
  const session = createSqliteSession(driver);
  const job = session.writeDraft('r', revision, 'late');
  const rejection = assert.rejects(job, { name: 'AbortError' });
  await entered.promise;
  const closing = session.close();
  assert.equal(session.close(), closing);
  assert.throws(() => session.readDraft('r'), { name: 'AbortError' });
  release.resolve();
  await rejection;
  await closing;
  assert.equal(commits, 0);
  const fresh = createSqliteSession(openSqliteHarness(path, a));
  try {
    assert.deepEqual(await fresh.readDraft('r'), { revision, value: 'saved' });
  } finally {
    await fresh.close();
  }
});

test('close during already-started commit waits; old result is denied, durable edit remains in original scope only', async (t) => {
  const path = pathFor(t),
    driver = openSqliteHarness(path, a);
  const entered = gate(),
    release = gate();
  const commit = driver.commitDraft;
  driver.commitDraft = async (...args) => {
    entered.resolve();
    await release.promise;
    return commit(...args);
  };
  const session = createSqliteSession(driver);
  const job = session.writeDraft('r', null, 'committed during close');
  const rejected = assert.rejects(job, { name: 'AbortError' });
  await entered.promise;
  let closed = false;
  const closing = session.close().then(() => {
    closed = true;
  });
  await Promise.resolve();
  assert.equal(closed, false);
  release.resolve();
  await rejected;
  await closing;
  const fresh = createSqliteSession(openSqliteHarness(path, a)),
    other = createSqliteSession(openSqliteHarness(path, b));
  try {
    assert.equal((await fresh.readDraft('r')).value, 'committed during close');
    assert.equal(await other.readDraft('r'), null);
  } finally {
    await fresh.close();
    await other.close();
  }
});

test('driver lifetime abort also fences high-level session results and permits JS drain', async (t) => {
  const path = pathFor(t);
  const driver = openSqliteHarness(path, a);
  const controller = new AbortController();
  const entered = gate();
  driver.signal = controller.signal;
  driver.invalidate = () => controller.abort();
  driver.readDraft = () =>
    new Promise((_, reject) => {
      controller.signal.addEventListener('abort', () => reject(controller.signal.reason), {
        once: true,
      });
      entered.resolve();
    });
  const session = createSqliteSession(driver);
  const pending = session.readDraft('r');
  const rejected = assert.rejects(pending, { name: 'AbortError' });
  await entered.promise;
  const closing = session.close();
  assert.equal(session.close(), closing);
  await rejected;
  await closing;
  assert.throws(() => session.readDraft('r'), { name: 'AbortError' });
});
