import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDraftJournal } from '../src/features/records/draft-journal.js';
import { draftRecoveryDocument } from '../src/features/records/draft-recovery.js';

function gate() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
function fixture({ recovery, writeBarrier, failFirst = false } = {}) {
  const base = { id: 'a', kind: 'note', name: 'Initial', opaque: { keep: true } };
  let entry = recovery ? { revision: recovery.revision, value: recovery.value } : null;
  let n = 0;
  const statuses = [],
    writes = [];
  const conflict = () => Object.assign(Error('CAS mismatch'), { code: 'draft-conflict' });
  const repository = {
    read: async () => entry,
    async write(key, expected, value) {
      n++;
      writes.push(value);
      if (n === 1 && writeBarrier) await writeBarrier.promise;
      if (n === 1 && failFirst) throw Object.assign(Error('quota'), { name: 'QuotaExceededError' });
      if ((entry?.revision ?? null) !== expected) throw conflict();
      entry = { revision: 'r' + n, value };
      return entry.revision;
    },
    async discard(key, expected) {
      if (entry?.revision !== expected) throw conflict();
      entry = null;
    },
  };
  const journal = createDraftJournal({
    repository,
    key: 'key',
    base,
    existing: true,
    recovery,
    onStatus: (s) => statuses.push(s),
    now: () => 'test',
  });
  return {
    base,
    journal,
    statuses,
    writes,
    entry: () => entry,
    replace: (v) => {
      entry = v;
    },
  };
}
test('returning to original snapshot during a pending write is persisted, not skipped', async () => {
  const barrier = gate();
  const f = fixture({ writeBarrier: barrier }),
    changed = { ...f.base, name: 'Changed' };
  assert.equal(f.journal.observe(changed), true);
  const first = f.journal.flush(changed);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(f.journal.observe(f.base), true);
  const second = f.journal.flush(f.base);
  barrier.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(
    f.writes.map((v) => v.draft.name),
    ['Changed', 'Initial'],
  );
  assert.deepEqual(f.entry().value.draft, f.base);
  assert.equal(f.statuses.at(-1), 'stored');
});
test('later draft remains pending until committed; failed write can retry without losing previous revision', async () => {
  const f = fixture({ failFirst: true }),
    value = { ...f.base, name: 'New' };
  f.journal.observe(value);
  await assert.rejects(f.journal.flush(value), { name: 'QuotaExceededError' });
  assert.equal(f.statuses.at(-1), 'error');
  assert.equal(f.entry(), null);
  await f.journal.flush(value);
  assert.equal(f.entry().value.draft, value);
  assert.equal(f.statuses.at(-1), 'stored');
  await f.journal.discard();
  await f.journal.flush({ ...value, name: 'Late' });
  assert.equal(f.entry(), null);
  assert.equal(f.writes.length, 2);
});
test('reopened revision checks and discard reject a newer external draft', async () => {
  const base = { id: 'a', kind: 'note', name: 'Base' },
    draft = { ...base, name: 'Local' };
  const recovery = { revision: 'original', value: { base, draft, existing: true } };
  const f = fixture({ recovery });
  const other = {
    revision: 'other',
    value: { base, draft: { ...draft, name: 'Other' }, existing: true },
  };
  f.replace(other);
  await assert.rejects(f.journal.flush(draft, true), { code: 'draft-conflict' });
  await assert.rejects(f.journal.discard(), { code: 'draft-conflict' });
  assert.equal(f.entry(), other);
  assert.equal(f.statuses.at(-1), 'conflict');
});
test('explicit recovery export retains base, unsaved values and attachment bytes without workspace mutation', () => {
  const base = { id: 'a', kind: 'note', name: 'Base', opaque: [0, false, null] },
    draft = { ...base, name: 'Local', attachments: [{ url: 'data:image/png;base64,AQID' }] };
  const value = { base, draft, existing: true, updatedAt: 'test' };
  assert.deepEqual(JSON.parse(draftRecoveryDocument(value)), {
    format: 'simpul-editor-recovery',
    version: 1,
    ...value,
  });
});
