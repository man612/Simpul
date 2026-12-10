// Cross-runtime wire contract. No browser, Node, React or provider dependency.
// Changes to these values require client/server compatibility review.
export const batchLimit = 100;
// Existing raw attachment upload limit, shared with the browser reader.
export const rawFileByteLimit = 25 * 1024 * 1024;

export const fileHashPattern = /^[a-f0-9]{64}$/;
export const base64PrefixPattern = /^data:[^,]*;base64,$/i;

/** @typedef {{ field: 'background' | 'modelGLB' } | { field: 'url', index: number }} FileSlot */
/** @param {{ kind?: unknown, attachments?: unknown }} record @returns {FileSlot[]} */
export function fileSlots(record) {
  /** @type {FileSlot[]} */
  const slots = [];
  if (record.kind === 'floor') slots.push({ field: 'background' });
  if (record.kind === 'floor' || record.kind === 'device') slots.push({ field: 'modelGLB' });
  if (Array.isArray(record.attachments)) {
    record.attachments.forEach((entry, index) => {
      if (entry !== null && typeof entry === 'object' && !Array.isArray(entry)) slots.push({ field: 'url', index });
    });
  }
  return slots;
}

/**
 * Caller must obtain or validate the slot with fileSlots before indexing attachments.
 * @param {{ kind?: unknown, attachments?: unknown }} record
 * @param {number} [index]
 * @returns {unknown}
 */
export function fileOwner(record, index) {
  return index === undefined ? record : (/** @type {unknown[]} */ (record.attachments))[index];
}
