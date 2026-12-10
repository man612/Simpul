import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readBoundedBytes } from '../src/record-sync/bounded-bytes.js';
import { createRecordApi } from '../src/record-sync/record-api.js';
import { reconstructEntries, sha256 } from '../src/record-sync/file-transport.js';
import { rawFileByteLimit } from '../shared/contracts/record-sync.js';
import { fileByteLimit } from '../server/record-sync/limits.mjs';
import { workspaceBodyLimit } from '../server/workspace-limits.mjs';

test('bounded body reads exact bytes including empty files and cancels oversized streams even with misleading length', async () => {
  assert.equal(rawFileByteLimit, fileByteLimit);
  assert.equal(rawFileByteLimit, workspaceBodyLimit);
  assert.deepEqual(
    await readBoundedBytes(new Response(Uint8Array.of(1, 2, 3)), 3),
    Uint8Array.of(1, 2, 3),
  );
  assert.deepEqual(await readBoundedBytes(new Response(null), 0), new Uint8Array());
  let canceled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(Uint8Array.of(1, 2));
      controller.enqueue(Uint8Array.of(3, 4));
    },
    cancel() {
      canceled = true;
    },
  });
  await assert.rejects(
    readBoundedBytes(new Response(body, { headers: { 'content-length': '1' } }), 3),
    /terlalu besar/,
  );
  assert.equal(canceled, true);
  assert.equal(body.locked, false);
});

test('bounded body rejects interrupted streams and cancels a stalled read on session abort', async () => {
  const reason = new Error('network interrupted');
  const broken = new ReadableStream({
    start(controller) {
      controller.error(reason);
    },
  });
  await assert.rejects(readBoundedBytes(new Response(broken), 3), (error) => error === reason);
  assert.equal(broken.locked, false);
  const lifetime = new AbortController();
  let canceled = false;
  const stalled = new ReadableStream({
    cancel() {
      canceled = true;
    },
  });
  const work = readBoundedBytes(new Response(stalled), 3, lifetime.signal);
  const rejected = assert.rejects(work, { name: 'AbortError' });
  lifetime.abort();
  await rejected;
  assert.equal(canceled, true);
  assert.equal(stalled.locked, false);
});

test('raw API validates hash before request and rejects incomplete or oversized responses', async () => {
  const hash = 'a'.repeat(64);
  let calls = 0,
    reply;
  const api = createRecordApi(
    () => assert.fail('unexpected JSON request'),
    async () => {
      calls++;
      return reply;
    },
  );
  await assert.rejects(api.readFile('../secret'), /tidak valid/);
  assert.equal(calls, 0);
  reply = new Response(Uint8Array.of(1), { status: 206 });
  await assert.rejects(api.readFile(hash), /belum tersedia/);
  reply = new Response(new Uint8Array(rawFileByteLimit + 1));
  await assert.rejects(api.readFile(hash), /terlalu besar/);
  reply = new Response(new Uint8Array(0));
  assert.deepEqual(await api.readFile(hash), new Uint8Array());
});

test('corrupt cached byte type or hash is replaced only after verified download; failed repair leaves cache intact', async () => {
  const bytes = Uint8Array.of(1, 2, 3);
  const hash = await sha256(bytes);
  const entries = [
    {
      record: { id: 'r', kind: 'floor', name: 'Plan' },
      files: [{ field: 'background', hash, prefix: 'data:image/png;base64,' }],
    },
  ];
  for (const corrupt of [{ bad: true }, Uint8Array.of(9)]) {
    let cache = corrupt,
      writes = 0;
    const store = {
      cachedFile: () => cache,
      cacheFile: (_hash, value) => {
        writes++;
        cache = value;
      },
    };
    await assert.rejects(
      reconstructEntries(entries, store, () => Uint8Array.of(8)),
      /Checksum/,
    );
    assert.equal(cache, corrupt);
    assert.equal(writes, 0);
    const [entry] = await reconstructEntries(entries, store, () => bytes);
    assert.equal(entry.record.background, 'data:image/png;base64,AQID');
    assert.deepEqual(cache, bytes);
    assert.equal(writes, 1);
  }
});

test('all uploads are checked against the existing server limit before network or cache access', async () => {
  const fail = () => assert.fail('oversized operation reached network/cache');
  const api = createRecordApi(fail, fail);
  const small = {
    id: 'small',
    kind: 'floor',
    name: 'small',
    background: 'data:image/png;base64,AAEC',
  };
  const large = {
    id: 'large',
    kind: 'floor',
    name: 'large',
    background: 'data:image/png;base64,' + Buffer.alloc(rawFileByteLimit + 1).toString('base64'),
  };
  await assert.rejects(
    api.push(
      {
        operationId: 'test',
        sourceHash: 'source',
        changes: [small, large].map((record) => ({ id: record.id, record })),
      },
      { cacheFile: fail },
    ),
    /terlalu besar/,
  );
});
