import { isJsonObject, restoreRecordFiles, separateRecordFiles, sha256 } from '../../server/record-files.mjs';
import { inspectRelationships } from './legacy-contract.mjs';

function ordered(value) {
  if (value === null || ['boolean', 'string'].includes(typeof value) || Number.isFinite(value)) return value;
  if (Array.isArray(value)) return Array.from(value, ordered);
  if (isJsonObject(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
  throw new Error('Expected a JSON value');
}

export const fingerprintJson = value => sha256(JSON.stringify(ordered(value)));

function validateSource(source) {
  if (!isJsonObject(source) || !Array.isArray(source.data)) throw new Error('Expected a workspace JSON envelope');
  if (['dirty', 'base', 'conflicts'].some(field => Object.hasOwn(source, field))) {
    throw new Error('IndexedDB workspaces require separate backup and reconciliation');
  }
  const exported = Object.hasOwn(source, 'version');
  if (exported ? source.version !== 1 : source.id !== 'local' || !Number.isSafeInteger(source.revision) || source.revision < 0) {
    throw new Error('Expected a version 1 JSON export or a workspace row with a valid revision');
  }
  const ids = new Set();
  for (const [position, record] of source.data.entries()) {
    if (!isJsonObject(record) || !['id', 'kind', 'name'].every(key => typeof record[key] === 'string')
        || !record.id.trim() || !record.kind.trim()) {
      throw new Error('Malformed record at index ' + position);
    }
    if (ids.has(record.id)) throw new Error('Duplicate record ID at index ' + position);
    ids.add(record.id);
  }
}

export function planWorkspace(source) {
  validateSource(source);
  // Clone canonical JSON before editing. Record order and every opaque JSON value survive.
  const normalized = ordered(source);
  const sourceHash = sha256(JSON.stringify(normalized));
  const { data, ...metadata } = normalized;
  const report = inspectRelationships(data);
  const blobs = new Map();
  const records = data.map(record => separateRecordFiles(record, blobs, report.issues));
  const manifest = {
    version: 2,
    sourceHash,
    metadata,
    records,
    blobs: Object.fromEntries(blobs),
  };
  return { manifest, report };
}

export function restoreWorkspace(manifest) {
  if (manifest?.version !== 2) throw new Error('Expected a version 2 staging manifest');
  const data = restoreRecordFiles(manifest.records, new Map(Object.entries(manifest.blobs)));
  const source = { ...manifest.metadata, data };
  validateSource(source);
  if (fingerprintJson(source) !== manifest.sourceHash) throw new Error('Workspace checksum mismatch');
  return source;
}
