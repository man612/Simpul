import { createHash } from 'node:crypto';
import { inspectRelationships } from './legacy-contract.mjs';

const sha256 = value => createHash('sha256').update(value).digest('hex');
const object = value => value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

function ordered(value) {
  if (value === null || ['boolean', 'string'].includes(typeof value) || Number.isFinite(value)) return value;
  if (Array.isArray(value)) return Array.from(value, ordered);
  if (object(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])]));
  throw new Error('Expected a JSON value');
}

const canonical = value => JSON.stringify(ordered(value));

function validateSource(source) {
  if (!object(source) || !Array.isArray(source.data)) throw new Error('Expected a workspace JSON envelope');
  if (['dirty', 'base', 'conflicts'].some(field => Object.hasOwn(source, field))) {
    throw new Error('IndexedDB workspaces require separate backup and reconciliation');
  }
  const exported = Object.hasOwn(source, 'version');
  if (exported ? source.version !== 1 : source.id !== 'local' || !Number.isSafeInteger(source.revision) || source.revision < 0) {
    throw new Error('Expected a version 1 JSON export or a workspace row with a valid revision');
  }
  const ids = new Set();
  for (const [position, record] of source.data.entries()) {
    if (!object(record) || !['id', 'kind', 'name'].every(key => typeof record[key] === 'string')
        || !record.id.trim() || !record.kind.trim()) {
      throw new Error('Malformed record at index ' + position);
    }
    if (ids.has(record.id)) throw new Error('Duplicate record ID at index ' + position);
    ids.add(record.id);
  }
}

function fileSlots(record) {
  const slots = [];
  if (record.kind === 'floor') slots.push({ field: 'background' });
  if (record.kind === 'floor' || record.kind === 'device') slots.push({ field: 'modelGLB' });
  if (Array.isArray(record.attachments)) {
    record.attachments.forEach((entry, index) => {
      if (object(entry)) slots.push({ field: 'url', index });
    });
  }
  return slots;
}

function ownerOf(record, { index }) {
  return index === undefined ? record : record.attachments[index];
}

function splitDataUrl(url) {
  if (typeof url !== 'string') return null;
  const comma = url.indexOf(',');
  if (comma < 0) return null;
  const prefix = url.slice(0, comma + 1);
  if (!/^data:[^,]*;base64,$/i.test(prefix)) return null;
  const base64 = url.slice(comma + 1);
  const bytes = Buffer.from(base64, 'base64');
  return bytes.toString('base64') === base64 ? { prefix, base64, bytes } : null;
}

export function planWorkspace(source) {
  validateSource(source);
  // Clone canonical JSON before editing. Record order and every opaque JSON value survive.
  const normalized = ordered(source);
  const sourceHash = sha256(JSON.stringify(normalized));
  const { data, ...metadata } = normalized;
  const report = inspectRelationships(data);
  const blobs = new Map();
  const records = data.map(record => {
    const files = [];
    if (Object.hasOwn(record, 'attachments') && record.attachments != null && !Array.isArray(record.attachments)) {
      report.issues.push({ code: 'unexpected-attachments-shape', recordId: record.id });
    }
    for (const slot of fileSlots(record)) {
      const owner = ownerOf(record, slot);
      const value = owner[slot.field];
      if (value === undefined || value === null || value === '') continue;
      const file = splitDataUrl(value);
      if (!file) {
        report.issues.push({ code: 'unextracted-file-value', recordId: record.id, ...slot });
        continue;
      }
      const hash = sha256(file.bytes);
      blobs.set(hash, file.base64);
      files.push({ ...slot, hash, prefix: file.prefix });
      delete owner[slot.field];
    }
    return { record, files };
  });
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
  const verifiedBlobs = new Map();
  const data = manifest.records.map(({ record: legacy, files }) => {
    const record = structuredClone(legacy);
    const slots = fileSlots(record);
    for (const { field, index, hash, prefix } of files) {
      if (!slots.some(slot => slot.field === field && slot.index === index)
          || typeof prefix !== 'string' || !/^data:[^,]*;base64,$/i.test(prefix)
          || typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) {
        throw new Error('Invalid staged file link');
      }
      if (!verifiedBlobs.has(hash)) {
        const base64 = manifest.blobs[hash];
        if (!Object.hasOwn(manifest.blobs, hash) || typeof base64 !== 'string') throw new Error('Missing staged blob');
        const bytes = Buffer.from(base64, 'base64');
        if (bytes.toString('base64') !== base64 || sha256(bytes) !== hash) throw new Error('Staged blob checksum mismatch');
        verifiedBlobs.set(hash, base64);
      }
      const owner = ownerOf(record, { index });
      if (Object.hasOwn(owner, field)) throw new Error('Duplicate or occupied staged file slot');
      owner[field] = prefix + verifiedBlobs.get(hash);
    }
    return record;
  });
  if (Object.keys(manifest.blobs).length !== verifiedBlobs.size) throw new Error('Unreferenced staged blob');
  const source = { ...manifest.metadata, data };
  validateSource(source);
  if (sha256(canonical(source)) !== manifest.sourceHash) throw new Error('Workspace checksum mismatch');
  return source;
}
