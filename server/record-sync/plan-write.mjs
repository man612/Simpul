import { RecordSyncError } from './errors.mjs';

// Called only after the workspace/state locks and replay check. Pure version
// and position planning; no SQL, no mutation of caller-owned records.
export function planWrite(rows, prepared, state) {
  const current = new Map(rows.map(row => [row.id, row]));
  const conflicts = [];
  for (const { id, expectedVersion, record } of prepared) {
    const previous = current.get(id);
    const version = previous?.version ?? null;
    if (version !== expectedVersion || (record === null && previous?.deleted)) {
      conflicts.push({ id, version, deleted: previous?.deleted ?? false });
    }
  }
  if (conflicts.length) throw new RecordSyncError(409, 'record-version-conflict', { conflicts });

  let nextPosition = state.nextPosition;
  const entries = prepared.map(({ id, expectedVersion, record, files }) => ({
    id, version: (expectedVersion ?? 0) + 1,
    position: current.get(id)?.position ?? nextPosition++,
    record, files,
  }));
  return { entries, nextPosition };
}
