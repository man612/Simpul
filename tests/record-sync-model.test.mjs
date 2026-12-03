import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editIntents, mergePending, validatePage, workspaceView } from '../src/record-sync/model.js';
import { mergeRecords, resolveRecord } from '../src/sync-merge.js';

const record = (id, notes, name = id) => ({ id, kind: 'note', notes, name });
const head = (position, notes) => ({
  id: String(position), version: 1, position, record: record(String(position), notes),
});

test('offline intent keeps a revert to the base while the prior edit is in flight', () => {
  const confirmed = head(0, 'base');
  const candidate = record('0', 'in flight');
  const pending = { id: '0', base: confirmed.record, record: candidate, group: 4, order: 5 };
  const meta = { sequence: 6, outbox: { changes: [{ id: '0', record: candidate }] } };
  const change = editIntents(meta, [confirmed], [pending], () => [confirmed.record]);
  assert.equal(change.removals.length, 0);
  assert.deepEqual(change.writes.map(intent => [intent.group, intent.record.notes]), [[4, 'base']]);
  assert.deepEqual(editIntents({ ...meta, outbox: null }, [confirmed], [pending], () => [confirmed.record]).removals, ['0']);
});

test('overlapping mutations keep every member of a related group together', () => {
  const heads = [head(0, 'base'), head(1, 'base'), head(2, 'base')];
  const meta = { sequence: 0, outbox: null };
  const first = editIntents(meta, heads, [], rows => rows.map(row =>
    row.id === '2' ? row : { ...row, notes: 'first batch' }));
  const second = editIntents({ ...meta, sequence: first.sequence }, heads, first.writes,
    rows => rows.map(row => row.id === '0' ? row : { ...row, notes: 'second batch' }));
  assert.deepEqual(second.writes.map(intent => intent.id).sort(), ['0', '1', '2']);
  assert.equal(new Set(second.writes.map(intent => intent.group)).size, 1);
});

test('rebase preserves disjoint fields and retains an unresolved conflict over later remote changes', () => {
  const base = record('1', 'base');
  const pending = { id: '1', base, record: record('1', 'local'), group: 0, order: 1 };
  const disjoint = mergePending(pending, record('1', 'base', 'remote name'));
  assert.deepEqual(disjoint.record, record('1', 'local', 'remote name'));
  assert.equal(disjoint.conflict, null);
  const overlap = mergePending(disjoint, record('1', 'remote', 'remote name'));
  const later = mergePending(overlap, record('1', 'remote', 'later name'));
  assert.deepEqual(later.conflict.fields, { notes: { local: 'local', remote: 'remote' } });
  assert.deepEqual(workspaceView([{ ...head(1, 'remote'), record: later.conflict.remote }], [later]),
    [record('1', 'local', 'later name')]);
});

test('merge preserves opaque prototype-named JSON fields when resolving either side', () => {
  const base = { ...record('1', 'base'), ...JSON.parse('{"__proto__":{"raw":1}}') };
  const local = { ...base, ...JSON.parse('{"__proto__":{"raw":2}}') };
  const remote = { ...base, ...JSON.parse('{"__proto__":{"raw":3}}') };
  const { data, conflicts } = mergeRecords([base], [local], [remote]);
  assert.deepEqual(data, [local]);
  const [resolved] = resolveRecord(data, conflicts[0], 'remote');
  assert.deepEqual(resolved, remote);
  assert.equal(Object.getPrototypeOf(resolved), Object.prototype);
});

test('cursor validation rejects missing and reordered complete batches', () => {
  assert.doesNotThrow(() => validatePage(4, { head: 7, cursor: 6, batches: [{ cursor: 5 }, { cursor: 6 }] }));
  assert.throws(() => validatePage(4, { head: 7, cursor: 6, batches: [{ cursor: 6 }, { cursor: 5 }] }));
  assert.throws(() => validatePage(4, { head: 7, cursor: 4, batches: [] }));
});
