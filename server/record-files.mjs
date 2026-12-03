import { createHash } from 'node:crypto';

export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const isJsonObject = value =>
  value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

const prefixPattern = /^data:[^,]*;base64,$/i;

function fileSlots(record) {
  const slots = [];
  if (record.kind === 'floor') slots.push({ field: 'background' });
  if (record.kind === 'floor' || record.kind === 'device') slots.push({ field: 'modelGLB' });
  if (Array.isArray(record.attachments)) {
    record.attachments.forEach((entry, index) => {
      if (isJsonObject(entry)) slots.push({ field: 'url', index });
    });
  }
  return slots;
}

function ownerOf(record, index) {
  return index === undefined ? record : record.attachments[index];
}

function splitDataUrl(url) {
  if (typeof url !== 'string') return null;
  const comma = url.indexOf(',');
  if (comma < 0) return null;
  const prefix = url.slice(0, comma + 1);
  if (!prefixPattern.test(prefix)) return null;
  const base64 = url.slice(comma + 1);
  const bytes = Buffer.from(base64, 'base64');
  return bytes.toString('base64') === base64 ? { prefix, base64, bytes } : null;
}

// Callers supply a private copy so planning can separate bytes without copying large payloads twice.
export function separateRecordFiles(record, blobs, issues = []) {
  const files = [];
  if (record.attachments != null && !Array.isArray(record.attachments)) {
    issues.push({ code: 'unexpected-attachments-shape', recordId: record.id });
  }
  for (const slot of fileSlots(record)) {
    const owner = ownerOf(record, slot.index);
    const value = owner[slot.field];
    if (value === undefined || value === null || value === '') continue;
    const file = splitDataUrl(value);
    if (!file) {
      issues.push({ code: 'unextracted-file-value', recordId: record.id, ...slot });
      continue;
    }
    const hash = sha256(file.bytes);
    blobs.set(hash, file.base64);
    files.push({ ...slot, hash, prefix: file.prefix });
    delete owner[slot.field];
  }
  return { record, files };
}

export function restoreRecordFiles(entries, encodedBlobs) {
  const verifiedBlobs = new Map();
  const records = entries.map(({ record: legacy, files }) => {
    if (legacy === null) {
      if (files.length) throw new Error('Deleted record has staged files');
      return null;
    }
    const record = structuredClone(legacy);
    const slots = fileSlots(record);
    for (const { field, index, hash, prefix } of files) {
      if (!slots.some(slot => slot.field === field && slot.index === index)
          || typeof prefix !== 'string' || !prefixPattern.test(prefix)
          || typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) {
        throw new Error('Invalid staged file link');
      }
      if (!verifiedBlobs.has(hash)) {
        const base64 = encodedBlobs.get(hash);
        if (typeof base64 !== 'string') throw new Error('Missing staged blob');
        const bytes = Buffer.from(base64, 'base64');
        if (bytes.toString('base64') !== base64 || sha256(bytes) !== hash) throw new Error('Staged blob checksum mismatch');
        verifiedBlobs.set(hash, base64);
      }
      const owner = ownerOf(record, index);
      if (Object.hasOwn(owner, field)) throw new Error('Duplicate or occupied staged file slot');
      owner[field] = prefix + verifiedBlobs.get(hash);
    }
    return record;
  });
  if (encodedBlobs.size !== verifiedBlobs.size) throw new Error('Unreferenced staged blob');
  return records;
}
