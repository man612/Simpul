import { createHash } from 'node:crypto';
import { base64PrefixPattern, fileHashPattern, fileSlots, fileOwner } from '../shared/contracts/record-sync.js';

export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const isJsonObject = value =>
  value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

function splitDataUrl(url) {
  if (typeof url !== 'string') return null;
  const comma = url.indexOf(',');
  if (comma < 0) return null;
  const prefix = url.slice(0, comma + 1);
  if (!base64PrefixPattern.test(prefix)) return null;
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
    const owner = fileOwner(record, slot.index);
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

export function validateFileLinks(record, files) {
  if (!Array.isArray(files) || (record === null && files.length)) throw new Error('Invalid staged file link');
  const slots = record ? fileSlots(record) : [];
  const occupied = new Set();
  for (const { field, index, hash, prefix } of files) {
    if (!slots.some(slot => slot.field === field && slot.index === index)
        || typeof prefix !== 'string' || !base64PrefixPattern.test(prefix)
        || typeof hash !== 'string' || !fileHashPattern.test(hash)) {
      throw new Error('Invalid staged file link');
    }
    const key = JSON.stringify([field, index]);
    if (occupied.has(key) || Object.hasOwn(fileOwner(record, index), field)) {
      throw new Error('Duplicate or occupied staged file slot');
    }
    occupied.add(key);
  }
}

export function restoreRecordFiles(entries, encodedBlobs) {
  const verifiedBlobs = new Map();
  const records = entries.map(({ record: legacy, files }) => {
    validateFileLinks(legacy, files);
    if (legacy === null) return null;
    const record = structuredClone(legacy);
    for (const { field, index, hash, prefix } of files) {
      if (!verifiedBlobs.has(hash)) {
        const base64 = encodedBlobs.get(hash);
        if (typeof base64 !== 'string') throw new Error('Missing staged blob');
        const bytes = Buffer.from(base64, 'base64');
        if (bytes.toString('base64') !== base64 || sha256(bytes) !== hash) throw new Error('Staged blob checksum mismatch');
        verifiedBlobs.set(hash, base64);
      }
      const owner = fileOwner(record, index);
      owner[field] = prefix + verifiedBlobs.get(hash);
    }
    return record;
  });
  if (encodedBlobs.size !== verifiedBlobs.size) throw new Error('Unreferenced staged blob');
  return records;
}
