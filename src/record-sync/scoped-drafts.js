// Only used by the isolated authenticated rehearsal. The caller owns the DB partition.
// Keep a small deletion marker, without the discarded payload, so even an old
// tab that observed an absent draft cannot overwrite a later create/discard.
const keyPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
function draftKey(key) {
  if (typeof key !== 'string' || !keyPattern.test(key)) throw new Error('Invalid draft key');
  return 'draft-v1:' + key;
}

function readEntry(entry) {
  if (entry === undefined) return null;
  if (
    !entry ||
    typeof entry !== 'object' ||
    typeof entry.revision !== 'string' ||
    !entry.revision ||
    (entry.deleted === true
      ? Object.hasOwn(entry, 'value')
      : Object.hasOwn(entry, 'deleted') || !Object.hasOwn(entry, 'value'))
  ) {
    throw Object.assign(new Error('Invalid stored draft metadata'), { code: 'draft-corrupt' });
  }
  return entry;
}

export function createScopedDrafts(db) {
  async function update(key, expectedRevision, value, remove) {
    const storageKey = draftKey(key);
    if (expectedRevision !== null && (typeof expectedRevision !== 'string' || !expectedRevision)) {
      throw new Error('Invalid draft revision');
    }
    const tx = db.transaction('meta', 'readwrite');
    try {
      const prior = readEntry(await tx.store.get(storageKey));
      if ((prior?.revision ?? null) !== expectedRevision) {
        throw Object.assign(new Error('Draft changed in another tab'), { code: 'draft-conflict' });
      }
      // Idempotent explicit discard of an absent/deleted draft; no state change.
      if (remove && (!prior || prior.deleted === true)) {
        await tx.done;
        return prior?.revision ?? null;
      }
      const revision = crypto.randomUUID();
      const entry = remove ? { revision, deleted: true } : { revision, value };
      await tx.store.put(entry, storageKey);
      await tx.done;
      return revision;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* Already settled. */
      }
      await tx.done.catch(() => {});
      throw error;
    }
  }
  return {
    // null means never observed a stored entry; a deletion marker exposes the
    // revision needed to create again. A marker is not an unsaved draft.
    readDraft: async (key) => readEntry(await db.get('meta', draftKey(key))),
    writeDraft: (key, expectedRevision, value) => update(key, expectedRevision, value, false),
    discardDraft: (key, expectedRevision) => update(key, expectedRevision, null, true),
  };
}
