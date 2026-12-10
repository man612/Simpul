import {
  draftKey,
  readDraftEntry,
  validateDraftRevision,
  planDraftUpdate,
} from './draft-revision.js';

// The caller owns the DB partition. Keep deletion markers so stale absence
// and old revisions cannot resurrect a discarded draft.
export function createScopedDrafts(db) {
  async function update(key, expectedRevision, value, remove) {
    const storageKey = draftKey(key);
    validateDraftRevision(expectedRevision);
    const tx = db.transaction('meta', 'readwrite');
    try {
      const prior = readDraftEntry(await tx.store.get(storageKey));
      const { entry, revision } = planDraftUpdate(prior, expectedRevision, value, remove);
      if (entry) await tx.store.put(entry, storageKey);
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
    readDraft: async (key) => readDraftEntry(await db.get('meta', draftKey(key))),
    writeDraft: (key, expectedRevision, value) => update(key, expectedRevision, value, false),
    discardDraft: (key, expectedRevision) => update(key, expectedRevision, null, true),
  };
}
