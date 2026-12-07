import { equal, mergeRecords } from '../sync-merge.js';

import { batchLimit } from '../../shared/contracts/record-sync.js';
export { batchLimit };
const list = record => record === null ? [] : [record];

export function mergePending(pending, remote) {
  const { data, conflicts } = mergeRecords(list(pending.base), list(pending.record), list(remote));
  const conflict = conflicts[0];
  if (conflict) return { ...pending, conflict };
  const record = data[0] ?? null;
  return equal(record, remote) ? null : { ...pending, base: remote, record, conflict: null };
}

export const visibleRecord = pending => pending.conflict?.merged ?? pending.record;

export function workspaceView(records, pending) {
  const byId = new Map(pending.map(entry => [entry.id, entry]));
  const data = [];
  for (const entry of records.sort((a, b) => a.position - b.position)) {
    const record = byId.has(entry.id) ? visibleRecord(byId.get(entry.id)) : entry.record;
    if (record) data.push(record);
    byId.delete(entry.id);
  }
  for (const entry of [...byId.values()].sort((a, b) => a.order - b.order)) {
    const record = visibleRecord(entry);
    if (record) data.push(record);
  }
  return data;
}

export function editIntents(meta, records, pending, mutate) {
  const data = workspaceView(records, pending);
  const before = new Map(data.map(record => [record.id, record]));
  const after = new Map();
  for (const record of mutate(data.slice())) {
    if (typeof record?.id !== 'string' || !record.id.trim() || after.has(record.id)) {
      throw new Error('ID rekaman kosong atau duplikat.');
    }
    after.set(record.id, record);
  }
  const base = new Map(records.map(entry => [entry.id, entry.record]));
  const existing = new Map(pending.map(entry => [entry.id, entry]));
  const active = new Set(meta.outbox?.changes.map(change => change.id));
  const mergedGroups = new Set();
  const writes = new Map();
  const removals = [];
  let sequence = meta.sequence;
  let group = sequence++;
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(id);
    const next = after.get(id);
    if (old === next || equal(old, next)) continue;
    const prior = existing.get(id);
    if (prior?.conflict) throw new Error('Selesaikan konflik rekaman terlebih dahulu.');
    const remote = base.get(id) ?? null;
    const record = next ?? null;
    if (equal(record, remote) && !active.has(id)) {
      if (prior) removals.push(id);
      continue;
    }
    if (prior) {
      mergedGroups.add(prior.group);
      group = Math.min(group, prior.group);
    }
    writes.set(id, { id, base: prior ? prior.base : remote, record, order: prior?.order ?? sequence++ });
  }
  if (writes.size) {
    const removed = new Set(removals);
    for (const entry of pending) {
      if (mergedGroups.has(entry.group) && !writes.has(entry.id) && !removed.has(entry.id)) {
        writes.set(entry.id, entry);
      }
    }
    if (writes.size > batchLimit) throw new Error('Satu perubahan terkait dibatasi hingga 100 rekaman.');
  }
  return { sequence, removals, writes: [...writes.values()].map(entry => ({ ...entry, group })) };
}

export function validatePage(after, page) {
  const expected = after + page.batches.length;
  if (!Number.isSafeInteger(after) || !Number.isSafeInteger(page.head) || page.head < expected
      || page.cursor !== expected || page.batches.some((batch, index) => batch.cursor !== after + index + 1)
      || (page.batches.length === 0 && page.head !== after)) {
    throw new Error('Urutan sinkronisasi tidak valid.');
  }
}
