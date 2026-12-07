import { equal } from '../sync-merge.js';
import { mergePending, batchLimit } from './model.js';

const byId = records => new Map((records || []).map(record => [record.id, record]));

export function reconcileLegacy(legacy, snapshot) {
  if (!legacy?.dirty && !legacy?.conflicts?.length) return [];
  const confirmed = new Map(snapshot.records.map(entry => [entry.id, entry]));
  const saved = byId(legacy.data);
  const backup = legacy.base ?? (legacy.revision === snapshot.sourceRevision && snapshot.cursor === 0
    ? snapshot.records.flatMap(entry => entry.record ? [entry.record] : [])
    : null);
  const base = byId(backup);
  const unresolved = new Set((legacy.conflicts || []).map(conflict => conflict.id));
  const entries = [];

  for (const id of new Set([...saved.keys(), ...base.keys(), ...unresolved])) {
    const local = saved.get(id) ?? null;
    const remote = confirmed.get(id)?.record ?? null;
    const prior = base.get(id) ?? null;
    if (equal(local, remote) || (backup && equal(local, prior) && !unresolved.has(id))) continue;
    const order = entries.length;
    const entry = { id, base: prior, record: local, group: Math.floor(order / batchLimit) * batchLimit, order };
    if (unresolved.has(id) || !backup) {
      // Preserve an explicit choice where the legacy client lost its common ancestor.
      entries.push({ ...entry, conflict: {
        id, local, remote, reason: unresolved.has(id) ? 'Konflik dari ruang kerja lama' : 'Data lama tanpa versi dasar',
      }, legacyReview: true });
    } else {
      const rebased = mergePending(entry, remote);
      if (rebased) entries.push(rebased);
    }
  }
  return entries;
}
