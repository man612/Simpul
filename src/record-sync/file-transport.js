import {
  base64PrefixPattern,
  fileHashPattern,
  fileSlots,
  fileOwner,
  rawFileByteLimit,
} from '../../shared/contracts/record-sync.js';

export const filePath = (hash) => '/api/records/files/' + hash;

export async function sha256(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function base64ToBytes(encoded) {
  try {
    const decoded = atob(encoded);
    if (btoa(decoded) !== encoded) return null;
    const bytes = new Uint8Array(decoded.length);
    for (let index = 0; index < decoded.length; index++) bytes[index] = decoded.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

export async function attachmentHash(url) {
  if (typeof url !== 'string') return null;
  const comma = url.indexOf(',');
  if (!base64PrefixPattern.test(url.slice(0, comma + 1))) return null;
  const bytes = base64ToBytes(url.slice(comma + 1));
  return bytes ? sha256(bytes) : null;
}

export function bytesToBase64(bytes) {
  // Native conversion avoids a temporary binary string where supported.
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
  // Multiples of three keep padding only in the last chunk.
  const chunkSize = 8190;
  const chunks = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + chunkSize))));
  }
  return chunks.join('');
}

export async function separateChanges(changes) {
  const blobs = new Map();
  // Only this operation may reuse a successfully validated canonical body.
  const hashesByBody = new Map();
  const separated = [];
  for (const { record: source, ...change } of changes) {
    const record = structuredClone(source);
    const files = [];
    for (const slot of record ? fileSlots(record) : []) {
      const owner = fileOwner(record, slot.index);
      const value = owner[slot.field];
      if (typeof value !== 'string') continue;
      const comma = value.indexOf(',');
      const prefix = value.slice(0, comma + 1);
      if (!base64PrefixPattern.test(prefix) || prefix.length > 1024) continue;
      const body = value.slice(comma + 1);
      let hash = hashesByBody.get(body);
      if (hash === undefined) {
        const bytes = base64ToBytes(body);
        if (!bytes) continue;
        hash = await sha256(bytes);
        hashesByBody.set(body, hash);
        blobs.set(hash, bytes);
      }
      files.push({ ...slot, hash, prefix });
      delete owner[slot.field];
    }
    separated.push(files.length ? { ...change, record, files } : { ...change, record });
  }
  return { changes: separated, blobs };
}

const validBytes = (bytes) => bytes instanceof Uint8Array && bytes.byteLength <= rawFileByteLimit;

export async function reconstructEntries(entries, { cachedFile, cacheFile }, readFile) {
  const blobs = new Map();
  const result = [];
  for (const { files = [], record: encoded, ...entry } of entries) {
    const record = structuredClone(encoded);
    const slots = record ? fileSlots(record) : [];
    for (const { field, index, hash, prefix } of files) {
      if (
        !slots.some((slot) => slot.field === field && slot.index === index) ||
        !fileHashPattern.test(hash) ||
        !base64PrefixPattern.test(prefix)
      )
        throw new Error('Referensi lampiran tidak valid.');
      const owner = fileOwner(record, index);
      if (Object.hasOwn(owner, field)) throw new Error('Referensi lampiran ganda.');
      if (!blobs.has(hash)) {
        let bytes = await cachedFile(hash);
        if (!validBytes(bytes) || (await sha256(bytes)) !== hash) {
          bytes = await readFile(hash);
          if (!validBytes(bytes) || (await sha256(bytes)) !== hash)
            throw new Error('Checksum lampiran tidak cocok.');
          await cacheFile(hash, bytes);
        }
        blobs.set(hash, bytesToBase64(bytes));
      }
      owner[field] = prefix + blobs.get(hash);
    }
    result.push({ ...entry, record });
  }
  return result;
}
