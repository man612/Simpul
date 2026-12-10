import {
  draftKey,
  draftConflict,
  draftCorrupt,
  readDraftEntry,
  validateDraftRevision,
  planDraftUpdate,
} from '../record-sync/draft-revision.js';
import { packRow } from './sqlite-row-codec.js';
import { createAttachmentRows } from './sqlite-attachment-rows.js';

async function decodeDraft(raw, rows) {
  if (raw === null) return null;
  try {
    const entry = readDraftEntry(await rows.decode(raw));
    if (!entry) throw draftCorrupt();
    return entry;
  } catch (error) {
    if (error.code === 'sqlite-file-missing' || error.name === 'AbortError') throw error;
    throw draftCorrupt();
  }
}
// Independent key-level CAS: editing a draft does not invalidate a record
// transaction or force the record snapshot to load every saved draft.
export function createSqliteDrafts(driver, cache) {
  async function update(key, expectedRevision, value, remove) {
    const storageKey = draftKey(key);
    validateDraftRevision(expectedRevision);
    const raw = await driver.readDraft(storageKey);
    const rows = createAttachmentRows(cache);
    const prior = await decodeDraft(raw, rows);
    const { entry, revision } = planDraftUpdate(prior, expectedRevision, value, remove);
    if (entry) {
      const payload = await rows.encodePacked(packRow(entry));
      await rows.flush();
      if (!(await driver.commitDraft(storageKey, raw, payload))) throw draftConflict();
    }
    return revision;
  }
  return {
    readDraft: async (key) =>
      decodeDraft(await driver.readDraft(draftKey(key)), createAttachmentRows(cache)),
    writeDraft: (key, expectedRevision, value) => update(key, expectedRevision, value, false),
    discardDraft: (key, expectedRevision) => update(key, expectedRevision, null, true),
  };
}
