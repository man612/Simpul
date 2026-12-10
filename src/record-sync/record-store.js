import { openDB } from 'idb';
import { createScopedDrafts } from './scoped-drafts.js';
import { transact } from './workspace-transaction.js';
import { createLocalEdits } from './local-edits.js';
import { createReplicationState } from './replication-state.js';

export async function openRecordWorkspace(name = 'simpul-record-workspace', { scopeKey } = {}) {
  if (scopeKey !== undefined && name !== 'simpul-scoped-records-v1:' + scopeKey) {
    throw new Error('Invalid scoped database name');
  }
  const db = await openDB(name, 2, {
    upgrade(connection, previous, _next, transaction) {
      if (previous < 1) {
        connection.createObjectStore('confirmed', { keyPath: 'id' });
        connection.createObjectStore('pending', { keyPath: 'id' });
        connection.createObjectStore('meta');
        if (scopeKey !== undefined) transaction.objectStore('meta').put(scopeKey, 'scope');
      }
      connection.createObjectStore('files');
    },
    blocking() {
      db.close();
    },
  });
  if (scopeKey !== undefined) {
    try {
      if ((await db.get('meta', 'scope')) !== scopeKey)
        throw new Error('Scoped database metadata mismatch');
    } catch (error) {
      db.close();
      throw error;
    }
  }
  const read = (run) => transact(db, 'readonly', run);
  const write = (run) => transact(db, 'readwrite', run);

  return {
    ...createLocalEdits({ read, write }),
    ...createReplicationState(write),
    ...(scopeKey === undefined ? {} : createScopedDrafts(db)),
    state: () => read((state) => state),
    freezeRollback: (sourceHash) =>
      write(async (state, { pending, save }) => {
        if (state.cursor === null) return 'uninitialized';
        if (state.sourceHash !== sourceHash || state.outbox || (await pending.count()))
          return 'blocked';
        await save({ ...state, retired: true });
        return 'reconciled';
      }),
    cachedFile: (hash) => db.get('files', hash),
    cacheFile: (hash, bytes) => db.put('files', bytes, hash),
    close: () => db.close(),
  };
}
