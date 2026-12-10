import {
  batchLimit,
  fileHashPattern,
  base64PrefixPattern,
  fileSlots,
  fileOwner,
} from '../../shared/contracts/record-sync.js';
import { validatePage } from './model.js';

const object = (value) =>
  value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
const counter = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 2147483647;
const nonempty = (value) => typeof value === 'string' && Boolean(value.trim());
const invalid = () => {
  throw new Error('Isi rekaman sinkronisasi tidak valid.');
};

function validateEntries(entries, limit = Infinity) {
  if (!Array.isArray(entries) || entries.length > limit) invalid();
  const ids = new Set();
  const positions = new Set();
  for (const entry of entries) {
    if (
      !object(entry) ||
      !nonempty(entry.id) ||
      !counter(entry.version) ||
      entry.version === 0 ||
      !counter(entry.position) ||
      ids.has(entry.id) ||
      positions.has(entry.position)
    )
      invalid();
    const { record } = entry;
    if (
      record !== null &&
      (!object(record) ||
        record.id !== entry.id ||
        !nonempty(record.kind) ||
        typeof record.name !== 'string')
    )
      invalid();
    ids.add(entry.id);
    positions.add(entry.position);
    if (!Object.hasOwn(entry, 'files')) continue;
    if (!Array.isArray(entry.files)) invalid();
    const slots = record === null ? [] : fileSlots(record);
    const seen = new Set();
    for (const link of entry.files) {
      if (
        !object(link) ||
        typeof link.hash !== 'string' ||
        !fileHashPattern.test(link.hash) ||
        typeof link.prefix !== 'string' ||
        !base64PrefixPattern.test(link.prefix)
      )
        invalid();
      const { field, index } = link;
      if (!slots.some((slot) => slot.field === field && slot.index === index)) invalid();
      const key = JSON.stringify([field, index]);
      if (seen.has(key) || Object.hasOwn(fileOwner(record, index), field)) invalid();
      seen.add(key);
    }
  }
}

// Validate the full response before fetching/caching any attachment. Preserve
// opaque payload fields and unknown record kinds, not a closed product schema.
export function validateSnapshot(snapshot) {
  if (
    !object(snapshot) ||
    !counter(snapshot.cursor) ||
    !nonempty(snapshot.sourceHash) ||
    (Object.hasOwn(snapshot, 'sourceRevision') && !counter(snapshot.sourceRevision))
  ) {
    throw new Error('Data awal sinkronisasi tidak valid.');
  }
  validateEntries(snapshot.records);
}

export function validateFeed(after, page) {
  if (
    !object(page) ||
    !counter(after) ||
    !counter(page.head) ||
    !counter(page.cursor) ||
    !nonempty(page.sourceHash) ||
    !Array.isArray(page.batches) ||
    page.batches.length > batchLimit ||
    page.batches.some((batch) => !object(batch) || !counter(batch.cursor))
  ) {
    throw new Error('Urutan sinkronisasi tidak valid.');
  }
  validatePage(after, page);
  for (const batch of page.batches) {
    validateEntries(batch.changes, batchLimit);
    if (!batch.changes.length) invalid();
  }
}
