import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateSnapshot, validateFeed } from '../src/record-sync/incoming-records.js';
import { createRecordApi } from '../src/record-sync/record-api.js';

const row = (id = 'a', position = 0, version = 1) => ({
  id,
  position,
  version,
  record: { id, kind: 'future-kind', name: '', opaque: { values: [null, 0, false] } },
});
const snapshot = (records) => ({ cursor: 0, sourceRevision: 1, sourceHash: 'source', records });
const feed = (batches) => ({
  sourceHash: 'source',
  head: batches.length,
  cursor: batches.length,
  batches,
});
const batch = (cursor, changes) => ({ cursor, changes });
const validLink = {
  field: 'url',
  index: 0,
  hash: 'a'.repeat(64),
  prefix: 'data:image/png;base64,',
};
const attached = {
  ...row(),
  record: { ...row().record, attachments: [{ name: 'photo' }] },
  files: [validLink],
};

test('snapshot preserves opaque record kinds and payload fields, rejects invalid identities, counters and duplicate positions', () => {
  const valid = snapshot([attached, { ...row('b', 1, 2), record: null }]);
  const original = structuredClone(valid);
  assert.doesNotThrow(() => validateSnapshot(valid));
  assert.deepEqual(valid, original);
  for (const records of [
    null,
    [{}],
    [row(), row('a', 1)],
    [row(), row('b', 0)],
    [row('a', -1)],
    [row('a', 0, 0)],
    [row('a', 0, 2147483648)],
    [{ ...row(), record: undefined }],
    [{ ...row(), record: { ...row().record, id: 'other' } }],
    [{ ...row(), record: { ...row().record, kind: ' ' } }],
    [{ ...row(), record: { ...row().record, name: null } }],
  ])
    assert.throws(() => validateSnapshot(snapshot(records)), /sinkronisasi tidak valid/);
  for (const bad of [
    null,
    { ...valid, sourceHash: '' },
    { ...valid, cursor: -1 },
    { ...valid, sourceRevision: '1' },
  ])
    assert.throws(() => validateSnapshot(bad), /sinkronisasi tidak valid/);
});

test('feed validates complete ordered nonempty transactions and allows successive updates to the same record', () => {
  assert.doesNotThrow(() => validateFeed(0, feed([batch(1, [row()]), batch(2, [row('a', 0, 2)])])));
  assert.doesNotThrow(() => validateFeed(0, feed([])));
  for (const page of [
    null,
    { ...feed([]), batches: {} },
    { ...feed([]), head: 1 },
    feed([batch(2, [row()])]),
    feed([batch(1, [])]),
    feed([batch(1, [row(), row('a', 1)])]),
    feed([
      batch(
        1,
        Array.from({ length: 101 }, (_, i) => row(String(i), i)),
      ),
    ]),
    feed([batch(1, [row('a', 0, 1.5)])]),
  ])
    assert.throws(() => validateFeed(0, page), /sinkronisasi tidak valid/);
});

test('malformed attachment links are rejected before any attachment read or cache write in the entire response', async () => {
  for (const files of [
    null,
    [null],
    [{ ...validLink, hash: [validLink.hash] }],
    [{ ...validLink, prefix: ['data:image/png;base64,'] }],
    [{ ...validLink, index: 7 }],
    [validLink, validLink],
    [{ ...validLink, field: 'background' }],
  ]) {
    assert.throws(
      () => validateSnapshot(snapshot([{ ...attached, files }])),
      /sinkronisasi tidak valid/,
    );
  }
  assert.throws(
    () => validateSnapshot(snapshot([{ ...attached, record: null }])),
    /sinkronisasi tidak valid/,
  );
  assert.throws(
    () =>
      validateSnapshot(
        snapshot([
          { ...attached, record: { ...attached.record, attachments: [{ url: 'existing' }] } },
        ]),
      ),
    /sinkronisasi tidak valid/,
  );
  const fail = () => assert.fail('attachment accessed before full response validation');
  const store = { cachedFile: fail, cacheFile: fail };
  const malformed = { ...row('b', 1), record: { ...row('b', 1).record, id: 'wrong' } };
  const api = createRecordApi(
    async (path) =>
      path.startsWith('snapshot')
        ? snapshot([attached, malformed])
        : feed([batch(1, [attached]), batch(2, [malformed])]),
    fail,
  );
  await assert.rejects(api.snapshot(store), /sinkronisasi tidak valid/);
  await assert.rejects(api.feed(0, store), /sinkronisasi tidak valid/);
});

test('valid API hydration still restores verified attachment bytes and unknown payload fields', async () => {
  const bytes = Uint8Array.of(1, 2, 3);
  const { sha256 } = await import('../src/record-sync/file-transport.js');
  const hash = await sha256(bytes);
  const entry = { ...attached, files: [{ ...validLink, hash }] };
  const cache = new Map();
  const store = {
    cachedFile: (key) => cache.get(key),
    cacheFile: (key, data) => cache.set(key, data),
  };
  const api = createRecordApi(
    async () => snapshot([entry]),
    async (path) => {
      assert.equal(path, '/api/records/files/' + hash);
      return new Response(bytes);
    },
  );
  const result = await api.snapshot(store);
  assert.deepEqual(result.records[0].record.opaque, entry.record.opaque);
  assert.equal(result.records[0].record.attachments[0].url, 'data:image/png;base64,AQID');
  assert.equal(cache.size, 1);
});
