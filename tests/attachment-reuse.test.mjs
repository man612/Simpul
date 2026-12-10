import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRecordApi } from '../src/record-sync/record-api.js';
import { separateChanges, reconstructEntries, sha256 } from '../src/record-sync/file-transport.js';

const prefix = 'data:image/png;base64,';
function row(id, hash, version = 1, position = 0, mime = prefix) {
  return {
    id,
    version,
    position,
    record: { id, kind: 'floor', name: id, opaque: { untouched: true } },
    files: [{ field: 'background', hash, prefix: mime }],
  };
}

test('one feed page reuses verified bytes across batches, preserves ordering and revalidates on next call', async (t) => {
  const bytes = Uint8Array.of(1, 2, 3);
  const hash = await sha256(bytes);
  const batches = [
    {
      cursor: 1,
      changes: [row('a', hash), row('b', hash, 1, 1, 'data:image/png;BASE64,')],
      opaque: 1,
    },
    { cursor: 2, changes: [row('a', hash, 2)], opaque: 2 },
    { cursor: 3, changes: [row('c', hash, 1, 2)], opaque: 3 },
  ];
  const response = { head: 3, cursor: 3, sourceHash: 'source', batches };
  const original = structuredClone(response);
  let reads = 0,
    downloads = 0,
    writes = 0,
    digests = 0,
    cached;
  const digest = crypto.subtle.digest.bind(crypto.subtle);
  t.mock.method(crypto.subtle, 'digest', (...args) => {
    digests++;
    return digest(...args);
  });
  const store = {
    cachedFile: () => {
      reads++;
      return cached;
    },
    cacheFile: (_hash, value) => {
      writes++;
      cached = value;
    },
  };
  let corrupt = false;
  const api = createRecordApi(
    async () => response,
    async () => {
      downloads++;
      return new Response(corrupt ? Uint8Array.of(9) : bytes);
    },
  );
  const first = await api.feed(0, store);
  assert.deepEqual(
    first.batches.map((b) => [b.cursor, b.opaque, b.changes.map((c) => c.id)]),
    [
      [1, 1, ['a', 'b']],
      [2, 2, ['a']],
      [3, 3, ['c']],
    ],
  );
  assert.equal(first.batches[0].changes[1].record.background, 'data:image/png;BASE64,AQID');
  assert.equal(first.batches[1].changes[0].version, 2);
  assert.deepEqual(first.batches[2].changes[0].record.opaque, { untouched: true });
  assert.deepEqual(response, original);
  assert.deepEqual(
    { reads, downloads, writes, digests },
    { reads: 1, downloads: 1, writes: 1, digests: 1 },
  );
  assert.deepEqual(await api.feed(0, store), first);
  assert.deepEqual(
    { reads, downloads, writes, digests },
    { reads: 2, downloads: 1, writes: 1, digests: 2 },
  );
  cached = Uint8Array.of(0);
  corrupt = true;
  await assert.rejects(api.feed(0, store), /Checksum/);
  assert.deepEqual(cached, Uint8Array.of(0));
  assert.deepEqual(
    { reads, downloads, writes, digests },
    { reads: 3, downloads: 2, writes: 1, digests: 4 },
  );
});

test('outgoing operation hashes identical canonical content once without merging slot metadata or opaque URLs', async (t) => {
  const digest = crypto.subtle.digest.bind(crypto.subtle);
  let digests = 0;
  t.mock.method(crypto.subtle, 'digest', (...args) => {
    digests++;
    return digest(...args);
  });
  const record = {
    id: 'a',
    kind: 'floor',
    name: 'a',
    background: prefix + 'AQID',
    modelGLB: 'data:model/gltf-binary;base64,AQID',
    attachments: [
      { url: prefix + 'AQID' },
      { url: prefix + 'AQI=' },
      { url: prefix + 'AQI' },
      { url: 'https://example.invalid/opaque' },
    ],
  };
  const next = { ...record, id: 'b' };
  const changes = [record, next].map((r) => ({ id: r.id, record: r }));
  const before = structuredClone(changes);
  const separated = await separateChanges(changes);
  assert.equal(digests, 2);
  assert.equal(separated.blobs.size, 2);
  assert.deepEqual(changes, before);
  for (const entry of separated.changes) {
    assert.equal(entry.files.length, 4);
    assert.equal(entry.files[1].prefix, 'data:model/gltf-binary;base64,');
    assert.equal(entry.record.attachments[2].url, prefix + 'AQI');
    assert.equal(entry.record.attachments[3].url, 'https://example.invalid/opaque');
  }
  const cache = {
    cachedFile: (hash) => separated.blobs.get(hash),
    cacheFile: () => assert.fail('valid cache rewritten'),
  };
  assert.deepEqual(
    await reconstructEntries(separated.changes, cache, () => assert.fail('network')),
    changes,
  );
});

test('native and legacy chunked base64 encode exactly the same bytes at padding and chunk boundaries', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(Uint8Array.prototype, 'toBase64');
  const sizes = [0, 1, 2, 3, 8189, 8190, 8191, 8192, 16380, 16381, 65537];
  async function verify() {
    for (const size of sizes) {
      const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 31 + 7) % 256);
      const hash = await sha256(bytes);
      const [entry] = await reconstructEntries(
        [row('r', hash)],
        {
          cachedFile: () => bytes,
          cacheFile: () => assert.fail('rewrite'),
        },
        () => assert.fail('network'),
      );
      assert.equal(
        entry.record.background,
        prefix + Buffer.from(bytes).toString('base64'),
        'size ' + size,
      );
    }
  }
  await verify();
  try {
    Object.defineProperty(Uint8Array.prototype, 'toBase64', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    await verify();
  } finally {
    if (descriptor) Object.defineProperty(Uint8Array.prototype, 'toBase64', descriptor);
    else delete Uint8Array.prototype.toBase64;
  }
});
