// Only used by the isolated authenticated rehearsal. The caller owns the DB partition.
// Unique revision tokens avoid ABA: deleting then recreating a draft cannot make an
// old tab's stale revision valid again. No automatic expiry or legacy import.
const keyPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
function draftKey(key) {
  if (typeof key !== 'string' || !keyPattern.test(key)) throw new Error('Invalid draft key');
  return 'draft-v1:' + key;
}

export function createScopedDrafts(db) {
  async function update(key, expectedRevision, value, remove) {
    const storageKey = draftKey(key);
    if (expectedRevision !== null && (typeof expectedRevision !== 'string' || !expectedRevision)) {
      throw new Error('Invalid draft revision');
    }
    const tx = db.transaction('meta', 'readwrite');
    try {
      const prior = await tx.store.get(storageKey);
      if ((prior?.revision ?? null) !== expectedRevision) {
        throw Object.assign(new Error('Draft changed in another tab'), { code: 'draft-conflict' });
      }
      if (remove) {
        if (prior) await tx.store.delete(storageKey);
        await tx.done;
        return null;
      }
      const entry = { revision: crypto.randomUUID(), value };
      await tx.store.put(entry, storageKey);
      await tx.done;
      return entry.revision;
    } catch (error) {
      try { tx.abort(); } catch { /* Already settled. */ }
      await tx.done.catch(() => {});
      throw error;
    }
  }
  return {
    readDraft: async key => (await db.get('meta', draftKey(key))) ?? null,
    writeDraft: (key, expectedRevision, value) => update(key, expectedRevision, value, false),
    discardDraft: (key, expectedRevision) => update(key, expectedRevision, null, true),
  };
}
