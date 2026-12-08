import { fingerprintJson } from '../migration/workspace-plan.mjs';
import { separateRecordFiles, validateFileLinks } from '../record-files.mjs';
import { maxBatchSize, maxCounter } from './limits.mjs';
import { RecordSyncError } from './errors.mjs';

export function operationInput(operation) {
  const { operationId, changes } = operation ?? {};
  if (typeof operationId !== 'string' || !operationId.trim() || operationId.length > 128
      || !Array.isArray(changes) || !changes.length || changes.length > maxBatchSize) {
    throw new RecordSyncError(400, 'invalid-operation');
  }
  const ids = new Set();
  for (const change of changes) {
    if (!change || typeof change !== 'object') throw new RecordSyncError(400, 'invalid-change');
    const { id, expectedVersion, record } = change;
    if (typeof id !== 'string' || !id.trim() || ids.has(id)
        || (expectedVersion !== null && (!Number.isInteger(expectedVersion) || expectedVersion <= 0 || expectedVersion > maxCounter))
        || (record === null ? expectedVersion === null : record?.id !== id
          || typeof record.kind !== 'string' || !record.kind.trim() || typeof record.name !== 'string')) {
      throw new RecordSyncError(400, 'invalid-change');
    }
    ids.add(id);
  }
  try {
    const json = JSON.stringify(changes);
    const requestBytes = Buffer.byteLength(json);
    const requestHash = fingerprintJson(changes);
    const blobs = new Map();
    const prepared = changes.map(({ id, expectedVersion, record, files = [] }) => {
      validateFileLinks(record, files);
      const separated = record === null ? { record, files: [] } : separateRecordFiles(structuredClone(record), blobs);
      return { id, expectedVersion, record: separated.record, files: [...files, ...separated.files] };
    });
    return { ids: [...ids], requestHash, requestBytes, blobs, prepared };
  } catch {
    throw new RecordSyncError(400, 'invalid-change');
  }
}

export const acknowledgement = (cursor, changes) => ({
  cursor,
  versions: changes.map(({ id, version }) => ({ id, version })),
});
