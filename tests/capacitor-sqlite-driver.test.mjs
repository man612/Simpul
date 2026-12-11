import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { createCapacitorSqliteDriver } from '../src/native/capacitor-sqlite-driver.js';

const session = '11111111-1111-1111-1111-111111111111';
const token = '22222222-2222-2222-2222-222222222222';
const digest = (data) => createHash('sha256').update(data).digest('hex');
const denied = (code) => Object.assign(Error('private transport details'), { code });
function fixture(handle) {
  const controller = new AbortController();
  const page = new EventTarget();
  const requests = [];
  const driver = createCapacitorSqliteDriver({
    session,
    signal: controller.signal,
    page,
    plugin: {
      async command(envelope) {
        assert.deepEqual(Object.keys(envelope).sort(), ['message', 'session']);
        assert.equal(envelope.session, session);
        const request = JSON.parse(envelope.message);
        requests.push(request);
        return handle(request);
      },
    },
  });
  return { driver, controller, page, requests };
}
function gate() {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

test('metadata envelopes preserve false CAS and null drafts', async () => {
  const snapshot = { token: null, rows: [] };
  const { driver, requests } = fixture(({ op }) => {
    if (op === 'snapshot') return snapshot;
    if (op === 'readDraft') return { payload: null };
    return { committed: false };
  });
  try {
    assert.deepEqual(await driver.snapshot(), snapshot);
    const changes = [{ op: 'put', bucket: 'confirmed', key: 'a', payload: 'opaque' }];
    assert.equal(await driver.commit(null, changes), false);
    assert.equal(await driver.readDraft('draft-v1:a'), null);
    assert.equal(await driver.commitDraft('draft-v1:a', null, 'opaque'), false);
    assert.deepEqual(requests, [
      { op: 'snapshot' },
      { op: 'commit', expected: null, changes },
      { op: 'readDraft', key: 'draft-v1:a' },
      { op: 'commitDraft', key: 'draft-v1:a', expected: null, payload: 'opaque' },
    ]);
  } finally {
    driver.close();
  }
});

test('chunked transport preserves empty, partial-chunk and maximum files', async () => {
  for (const size of [0, 65537, 25 * 1024 * 1024]) {
    const original = new Uint8Array(size).fill(0xa5);
    let saved,
      written = 0;
    const { driver } = fixture((request) => {
      if (request.op === 'beginWrite') {
        saved = new Uint8Array(request.size);
        return { token };
      }
      if (request.op === 'append') {
        assert.equal(request.token, token);
        assert.equal(request.offset, written);
        const part = Buffer.from(request.data, 'base64');
        assert.equal(part.length, Math.min(65536, size - written));
        saved.set(part, written);
        written += part.length;
        return {};
      }
      if (request.op === 'finishWrite') {
        assert.equal(written, size);
        return {};
      }
      if (request.op === 'beginRead') return { found: true, token, size };
      if (request.op === 'read') {
        return {
          data: Buffer.from(saved.subarray(request.offset, request.offset + 65536)).toString(
            'base64',
          ),
        };
      }
      assert.equal(request.op, 'finishRead');
      return {};
    });
    try {
      await driver.writeFile(digest(original), original);
      assert.deepEqual(await driver.readFile(digest(original)), original);
    } finally {
      driver.close();
    }
  }
});

test('reject overlapping calls without a queue, and bound requests before dispatch', async () => {
  const entered = gate();
  const response = gate();
  const { driver, requests } = fixture(() => {
    entered.resolve();
    return response.promise;
  });
  const pending = driver.snapshot();
  await entered.promise;
  await assert.rejects(driver.readDraft('draft-v1:a'), { code: 'session-busy' });
  response.resolve({ token: null, rows: [] });
  await pending;
  await assert.rejects(driver.commitDraft('draft-v1:a', null, 'é'.repeat(600000)), {
    code: 'invalid-command',
  });
  await assert.rejects(driver.writeFile('f'.repeat(64), new Uint8Array(25 * 1024 * 1024 + 1)), {
    code: 'invalid-command',
  });
  assert.equal(requests.length, 1);
  driver.close();
});

test('account abort, pagehide and explicit close deny pending and subsequent results', async () => {
  for (const stop of [
    ({ controller }) => controller.abort(),
    ({ page }) => page.dispatchEvent(new Event('pagehide')),
    ({ driver }) => driver.close(),
  ]) {
    const entered = gate();
    const response = gate();
    const f = fixture(() => {
      entered.resolve();
      return response.promise;
    });
    const pending = f.driver.readDraft('draft-v1:a');
    await entered.promise;
    stop(f);
    await assert.rejects(pending, { name: 'AbortError' });
    await assert.rejects(f.driver.snapshot(), { name: 'AbortError' });
    response.resolve({ payload: 'old-account-secret' });
    assert.equal(f.requests.length, 1);
  }
});

test('failed append aborts known transfer once and never retries a write', async () => {
  const { driver, requests } = fixture(({ op }) => {
    if (op === 'beginWrite') return { token };
    if (op === 'append') throw denied('operation-failed');
    if (op === 'abort') return {};
    return { token: null, rows: [] };
  });
  try {
    const original = Uint8Array.of(1, 2, 3);
    await assert.rejects(driver.writeFile(digest(original), original), {
      code: 'operation-failed',
      message: 'operation-failed',
    });
    assert.deepEqual(
      requests.map(({ op }) => op),
      ['beginWrite', 'append', 'abort'],
    );
    assert.deepEqual(await driver.snapshot(), { token: null, rows: [] });
  } finally {
    driver.close();
  }
});

test('unknown transport and malformed replies permanently invalidate the handle', async () => {
  for (const handle of [
    () => {
      throw Error('private details');
    },
    () => ({ found: true, token, size: 25 * 1024 * 1024 + 1 }),
    () => ({ payload: 'unexpected' }),
  ]) {
    const { driver, requests } = fixture(handle);
    await assert.rejects(driver.readFile('f'.repeat(64)), { name: 'AbortError' });
    await assert.rejects(driver.snapshot(), { name: 'AbortError' });
    assert.equal(requests.length, 1);
  }
});

test('missing file returns null but a corrupted complete download never escapes', async () => {
  const missing = fixture(() => ({ found: false }));
  assert.equal(await missing.driver.readFile('f'.repeat(64)), null);
  missing.driver.close();
  const { driver, requests } = fixture(({ op }) => {
    if (op === 'beginRead') return { found: true, token, size: 3 };
    if (op === 'read') return { data: 'YWJj' };
    return {};
  });
  await assert.rejects(driver.readFile('f'.repeat(64)), { name: 'AbortError' });
  assert.deepEqual(
    requests.map(({ op }) => op),
    ['beginRead', 'read', 'finishRead'],
  );
});

test('first sanitized invalidation cause survives late replies and repeated close', async () => {
  const { driver, requests } = fixture(() => ({ unexpected: true }));
  const bad = { name: 'AbortError', code: 'invalid-response', message: 'invalid-response' };
  await assert.rejects(driver.snapshot(), bad);
  driver.close();
  await assert.rejects(driver.snapshot(), bad);
  assert.equal(requests.length, 1);
  const unknown = fixture(() => {
    throw Error('private details');
  });
  await assert.rejects(unknown.driver.snapshot(), {
    name: 'AbortError',
    code: 'transport-failed',
    message: 'transport-failed',
  });
  const hidden = fixture(() => ({ token: null, rows: [] }));
  hidden.page.dispatchEvent(new Event('pagehide'));
  await assert.rejects(hidden.driver.snapshot(), {
    name: 'AbortError',
    code: 'document-closed',
  });
  assert.equal(hidden.requests.length, 0);
});
