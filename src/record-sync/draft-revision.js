// Shared draft revision semantics for IndexedDB and the unmounted SQLite core.
const keyPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
export function draftKey(key) {
  if (typeof key !== 'string' || !keyPattern.test(key)) throw new Error('Invalid draft key');
  return 'draft-v1:' + key;
}
export function draftConflict() {
  return Object.assign(new Error('Draft changed in another tab'), { code: 'draft-conflict' });
}
export function draftCorrupt() {
  return Object.assign(new Error('Invalid stored draft metadata'), { code: 'draft-corrupt' });
}
export function readDraftEntry(entry) {
  if (entry === undefined) return null;
  if (
    !entry ||
    typeof entry !== 'object' ||
    typeof entry.revision !== 'string' ||
    !entry.revision ||
    (entry.deleted === true
      ? Object.hasOwn(entry, 'value')
      : Object.hasOwn(entry, 'deleted') || !Object.hasOwn(entry, 'value'))
  )
    throw draftCorrupt();
  return entry;
}
export function validateDraftRevision(expectedRevision) {
  if (expectedRevision !== null && (typeof expectedRevision !== 'string' || !expectedRevision)) {
    throw new Error('Invalid draft revision');
  }
}
export function planDraftUpdate(prior, expectedRevision, value, remove) {
  validateDraftRevision(expectedRevision);
  if ((prior?.revision ?? null) !== expectedRevision) throw draftConflict();
  if (remove && (!prior || prior.deleted === true))
    return { entry: null, revision: prior?.revision ?? null };
  const revision = crypto.randomUUID();
  return { revision, entry: remove ? { revision, deleted: true } : { revision, value } };
}
