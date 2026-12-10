import {
  draftKey,
  draftConflict,
  draftCorrupt,
  readDraftEntry,
  validateDraftRevision,
  planDraftUpdate,
} from '../record-sync/draft-revision.js';
import { encodeRow, decodeRow } from './sqlite-row-codec.js';

function decodeDraft(raw) {
  if (raw === null) return null;
  try {
    const entry = readDraftEntry(decodeRow(raw));
    if (!entry) throw draftCorrupt();
    return entry;
  } catch {
    throw draftCorrupt();
  }
}
// Independent key-level CAS: editing a draft does not invalidate a record
// transaction or force the record snapshot to load every saved draft.
export function createSqliteDrafts(driver) {
  async function update(key, expectedRevision, value, remove) {
    const storageKey = draftKey(key);
    validateDraftRevision(expectedRevision);
    const raw = await driver.readDraft(storageKey);
    const prior = decodeDraft(raw);
    const { entry, revision } = planDraftUpdate(prior, expectedRevision, value, remove);
    if (entry && !(await driver.commitDraft(storageKey, raw, encodeRow(entry))))
      throw draftConflict();
    return revision;
  }
  return {
    readDraft: async (key) => decodeDraft(await driver.readDraft(draftKey(key))),
    writeDraft: (key, expectedRevision, value) => update(key, expectedRevision, value, false),
    discardDraft: (key, expectedRevision) => update(key, expectedRevision, null, true),
  };
}
