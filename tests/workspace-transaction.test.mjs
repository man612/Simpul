import assert from 'node:assert/strict';
import { test } from 'node:test';
import { transact } from '../src/record-sync/workspace-transaction.js';

function fixture({ state, failRead, failCommit, abortThrows } = {}) {
  const calls = [];
  let resolveDone, rejectDone;
  const done = new Promise((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });
  const stores = {
    meta: {
      async get(key) {
        calls.push(['get', key]);
        if (failRead) throw failRead;
        return state;
      },
      async put(value, key) {
        calls.push(['put', key, value]);
      },
    },
    confirmed: {},
    pending: {},
  };
  const db = {
    transaction(names, mode) {
      calls.push(['transaction', names, mode]);
      return {
        objectStore(name) {
          return stores[name];
        },
        done,
        abort() {
          calls.push(['abort']);
          rejectDone(new Error('aborted'));
          if (abortThrows) throw Error('settled');
        },
      };
    },
  };
  return { db, calls, stores, commit: () => (failCommit ? rejectDone(failCommit) : resolveDone()) };
}

test('workspace transaction waits for durable commit, not merely successful requests', async () => {
  const f = fixture();
  let finished = false,
    ready;
  const entered = new Promise((resolve) => {
    ready = resolve;
  });
  const work = transact(f.db, 'readwrite', async (state, access) => {
    assert.deepEqual(state, { cursor: null, sourceHash: null, sequence: 0, outbox: null });
    assert.equal(access.confirmed, f.stores.confirmed);
    assert.equal(access.pending, f.stores.pending);
    await access.save({ ...state, sequence: 1 });
    ready();
    return 'saved';
  }).then((value) => {
    finished = true;
    return value;
  });
  await entered;
  assert.equal(finished, false);
  assert.deepEqual(f.calls[0], ['transaction', ['confirmed', 'pending', 'meta'], 'readwrite']);
  f.commit();
  assert.equal(await work, 'saved');
  assert.equal(finished, true);
});

test('workspace transaction propagates read, callback and commit failures without replacing original error', async () => {
  const failure = new Error('original');
  const read = fixture({ failRead: failure, abortThrows: true });
  await assert.rejects(
    transact(read.db, 'readonly', () => assert.fail('callback ran')),
    (error) => error === failure,
  );
  assert.deepEqual(read.calls.at(-1), ['abort']);
  const callback = fixture();
  await assert.rejects(
    transact(callback.db, 'readwrite', () => {
      throw failure;
    }),
    (error) => error === failure,
  );
  assert.deepEqual(callback.calls.at(-1), ['abort']);
  const commit = fixture({ failCommit: failure, abortThrows: true });
  let ready;
  const entered = new Promise((resolve) => {
    ready = resolve;
  });
  const work = transact(commit.db, 'readwrite', () => {
    ready();
    return 'not durable';
  });
  const rejected = assert.rejects(work, (error) => error === failure);
  await entered;
  commit.commit();
  await rejected;
  assert.deepEqual(commit.calls.at(-1), ['abort']);
});
