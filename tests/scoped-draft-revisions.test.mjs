import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createScopedDrafts } from '../src/record-sync/scoped-drafts.js';

// Minimal deterministic storage adapter; real IndexedDB is exercised separately.
function fixture(initial) {
  const entries = new Map(initial);
  let failure;
  const drafts = createScopedDrafts({
    get: async (_store, key) => entries.get(key),
    transaction(name, mode) {
      assert.equal(name, 'meta');
      assert.equal(mode, 'readwrite');
      return {
        store: {
          get: async (key) => entries.get(key),
          put: async (value, key) => {
            if (failure) throw failure;
            entries.set(key, structuredClone(value));
          },
        },
        done: Promise.resolve(),
        abort() {},
      };
    },
  });
  return {
    drafts,
    entries,
    fail(error) {
      failure = error;
    },
  };
}

test('discard leaves only revision marker; stale absence and stale live revisions cannot recreate', async () => {
  const { drafts, entries } = fixture();
  assert.equal(await drafts.readDraft('r'), null);
  assert.equal(await drafts.discardDraft('r', null), null);
  const first = await drafts.writeDraft('r', null, { text: 'private draft' });
  const deleted = await drafts.discardDraft('r', first);
  assert.notEqual(deleted, first);
  assert.deepEqual(await drafts.readDraft('r'), { revision: deleted, deleted: true });
  assert.deepEqual(entries.get('draft-v1:r'), { revision: deleted, deleted: true });
  assert.equal(await drafts.discardDraft('r', deleted), deleted);
  for (const revision of [null, first]) {
    await assert.rejects(drafts.writeDraft('r', revision, 'stale'), { code: 'draft-conflict' });
    await assert.rejects(drafts.discardDraft('r', revision), { code: 'draft-conflict' });
  }
  const recreated = await drafts.writeDraft('r', deleted, { text: 'new' });
  assert.notEqual(recreated, deleted);
  await assert.rejects(drafts.writeDraft('r', deleted, 'stale'), { code: 'draft-conflict' });
  assert.deepEqual(await drafts.readDraft('r'), { revision: recreated, value: { text: 'new' } });
});

test('existing live draft shape remains readable; invalid metadata fails closed without repair or removal', async () => {
  const { drafts, entries } = fixture([
    ['draft-v1:old', { revision: 'old-token', value: { note: 'saved' } }],
  ]);
  assert.deepEqual(await drafts.readDraft('old'), {
    revision: 'old-token',
    value: { note: 'saved' },
  });
  const rev = await drafts.writeDraft('old', 'old-token', { note: 'edited' });
  assert.notEqual(rev, 'old-token');
  for (const corrupt of [
    null,
    {},
    { revision: '' },
    { revision: 'x' },
    { revision: 'x', deleted: false },
    { revision: 'x', deleted: true, value: 'payload' },
  ]) {
    entries.set('draft-v1:broken', corrupt);
    await assert.rejects(drafts.readDraft('broken'), { code: 'draft-corrupt' });
    await assert.rejects(drafts.writeDraft('broken', null, 'replacement'), {
      code: 'draft-corrupt',
    });
    await assert.rejects(drafts.discardDraft('broken', null), { code: 'draft-corrupt' });
    assert.deepEqual(entries.get('draft-v1:broken'), corrupt);
  }
});

test('failed draft writes propagate the original storage error and preserve the prior revision', async () => {
  const f = fixture();
  const rev = await f.drafts.writeDraft('r', null, 'previous');
  const error = new DOMException('simulated quota', 'QuotaExceededError');
  f.fail(error);
  await assert.rejects(f.drafts.writeDraft('r', rev, 'new'), (e) => e === error);
  await assert.rejects(f.drafts.discardDraft('r', rev), (e) => e === error);
  assert.deepEqual(await f.drafts.readDraft('r'), { revision: rev, value: 'previous' });
});
