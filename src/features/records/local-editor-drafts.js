import { openDB } from 'idb';
import { createScopedDrafts } from '../../record-sync/scoped-drafts.js';

let opening;
function database() {
  if (!opening) {
    opening = openDB('simpul-local-editor-drafts-v1', 1, {
      upgrade(db) {
        db.createObjectStore('meta');
      },
      blocking() {
        opening?.then((db) => db.close());
        opening = null;
      },
    }).catch((error) => {
      opening = null;
      throw error;
    });
  }
  return opening;
}
const prefix = 'draft-v1:';
export function validDraft(value) {
  return (
    value &&
    typeof value.existing === 'boolean' &&
    value.base &&
    value.draft &&
    typeof value.base.id === 'string' &&
    value.base.id === value.draft.id &&
    typeof value.base.kind === 'string' &&
    value.base.kind === value.draft.kind &&
    typeof value.draft.name === 'string'
  );
}
export const localDrafts = {
  async read(key) {
    const entry = await createScopedDrafts(await database()).readDraft(key);
    if (!entry || entry.deleted) return null;
    if (!validDraft(entry.value)) throw new Error('Draf lokal tidak valid.');
    return { key, ...entry };
  },
  async write(key, revision, value) {
    if (!validDraft(value)) throw new Error('Draf lokal tidak valid.');
    return createScopedDrafts(await database()).writeDraft(key, revision, value);
  },
  async discard(key, revision) {
    return createScopedDrafts(await database()).discardDraft(key, revision);
  },
  async list() {
    const db = await database();
    const tx = db.transaction('meta', 'readonly');
    const rows = [];
    // Only keep summaries in memory, not all attachment payloads.
    for (let cursor = await tx.store.openCursor(); cursor; cursor = await cursor.continue()) {
      if (typeof cursor.key !== 'string' || !cursor.key.startsWith(prefix)) continue;
      const entry = cursor.value;
      if (entry?.deleted === true) continue;
      const key = cursor.key.slice(prefix.length);
      if (!entry?.revision || !validDraft(entry.value)) {
        rows.push({ key, invalid: true });
        continue;
      }
      rows.push({
        key,
        name: entry.value.draft.name,
        kind: entry.value.draft.kind,
        updatedAt: entry.value.updatedAt,
      });
    }
    await tx.done;
    return rows.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  },
};
