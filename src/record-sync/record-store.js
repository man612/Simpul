import { openDB } from 'idb';
import { createScopedDrafts } from './scoped-drafts.js';
import { equal, resolveRecord } from '../sync-merge.js';
import { reconcileLegacy } from './legacy-reconcile.js';
import { editIntents, mergePending, validatePage, workspaceView } from './model.js';

const stores = ['confirmed', 'pending', 'meta'];
const empty = { cursor: null, sourceHash: null, sequence: 0, outbox: null };

async function transact(db, mode, run) {
  const tx = db.transaction(stores, mode);
  const meta = tx.objectStore('meta');
  try {
    const state = (await meta.get('state')) ?? empty;
    const result = await run(state, {
      confirmed: tx.objectStore('confirmed'),
      pending: tx.objectStore('pending'),
      save: next => meta.put(next, 'state'),
    });
    await tx.done;
    return result;
  } catch (error) {
    try { tx.abort(); } catch { /* The transaction already failed. */ }
    await tx.done.catch(() => {});
    throw error;
  }
}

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
    blocking() { db.close(); },
  });
  if (scopeKey !== undefined) {
    try {
      if (await db.get('meta', 'scope') !== scopeKey) throw new Error('Scoped database metadata mismatch');
    } catch (error) {
      db.close();
      throw error;
    }
  }
  const read = run => transact(db, 'readonly', run);
  const write = run => transact(db, 'readwrite', run);

  function view() {
    return read(async (state, { confirmed, pending }) => {
      const [records, intents] = await Promise.all([confirmed.getAll(), pending.getAll()]);
      return {
        ready: state.cursor !== null,
        data: workspaceView(records, intents),
        dirty: Boolean(intents.length || state.outbox),
        conflicts: intents.flatMap(intent => intent.conflict ? [intent.conflict] : []),
      };
    });
  }

  function initialize(snapshot, legacy = null) {
    return write(async (state, { confirmed, pending, save }) => {
      // A second tab may have downloaded the same initial snapshot.
      if (state.cursor !== null) return;
      if (!Number.isSafeInteger(snapshot.cursor) || snapshot.cursor < 0
          || typeof snapshot.sourceHash !== 'string' || !snapshot.sourceHash) {
        throw new Error('Data awal sinkronisasi tidak valid.');
      }
      const candidates = reconcileLegacy(legacy, snapshot);
      await Promise.all([
        ...snapshot.records.map(record => confirmed.add(record)),
        ...candidates.map(intent => pending.add(intent)),
        save({ ...state, cursor: snapshot.cursor, sourceHash: snapshot.sourceHash, sequence: candidates.length }),
      ]);
    });
  }

  function mutate(fn) {
    return write(async (state, { confirmed, pending, save }) => {
      if (state.cursor === null || state.retired) throw new Error('Ruang kerja belum siap.');
      const [records, intents] = await Promise.all([confirmed.getAll(), pending.getAll()]);
      const edits = editIntents(state, records, intents, fn);
      if (!edits.writes.length && !edits.removals.length) return;
      await Promise.all([
        ...edits.writes.map(entry => pending.put(entry)),
        ...edits.removals.map(id => pending.delete(id)),
        save({ ...state, sequence: edits.sequence }),
      ]);
    });
  }

  function resolve(id, choice) {
    return write(async (_state, { confirmed, pending }) => {
      const [intent, entry] = await Promise.all([pending.get(id), confirmed.get(id)]);
      if (!intent?.conflict) return;
      const base = entry?.record ?? null;
      const record = resolveRecord([], intent.conflict, choice)[0] ?? null;
      if (equal(record, base)) await pending.delete(id);
      else await pending.put({ ...intent, base, record, conflict: null, legacyReview: false });
    });
  }

  function prepare(after) {
    return write(async (state, { confirmed, pending, save }) => {
      if (state.retired || state.cursor !== after || state.outbox) return null;
      const intents = await pending.getAll();
      if (!intents.length || intents.some(intent => intent.conflict)) return null;

      const firstGroup = intents.reduce((min, intent) => Math.min(min, intent.group), Infinity);
      const group = intents.filter(intent => intent.group === firstGroup).sort((a, b) => a.order - b.order);
      const changes = await Promise.all(group.map(async ({ id, record }) => ({
        id, expectedVersion: (await confirmed.get(id))?.version ?? null, record,
      })));
      const outbox = { operationId: crypto.randomUUID(), sourceHash: state.sourceHash, changes, receipt: null };
      // Commit before a caller can attempt the network request.
      await save({ ...state, outbox });
      return outbox;
    });
  }

  function acknowledge(operationId, receipt) {
    return write(async (state, { save }) => {
      if (state.outbox?.operationId !== operationId) return;
      if (!Number.isSafeInteger(receipt.cursor) || receipt.cursor <= state.cursor) {
        throw new Error('Tanda terima sinkronisasi tidak valid.');
      }
      await save({ ...state, outbox: { ...state.outbox, receipt: receipt.cursor } });
    });
  }

  function reject(operationId) {
    return write(async (state, { save }) => {
      if (state.outbox?.operationId !== operationId || state.outbox.receipt !== null) return;
      // Only an explicit atomic version rejection can retire an unacknowledged request.
      await save({ ...state, outbox: null });
    });
  }

  function applyPage(after, page) {
    validatePage(after, page);
    return write(async (state, { confirmed, pending, save }) => {
      if (state.retired || state.cursor !== after || (state.outbox && state.outbox.receipt === null)) return false;
      if (page.sourceHash !== state.sourceHash) throw new Error('Sumber sinkronisasi berubah.');
      let outbox = state.outbox;
      for (const batch of page.batches) {
        const own = outbox?.receipt === batch.cursor;
        if (own && !equal(outbox.changes, batch.changes.map(({ id, version, record }) => ({
          id, expectedVersion: version === 1 ? null : version - 1, record,
        })))) {
          throw new Error('Isi perubahan berbeda dari tanda terima.');
        }
        for (const entry of batch.changes) {
          const prior = await confirmed.get(entry.id);
          if (entry.version !== (prior?.version ?? 0) + 1) throw new Error('Versi rekaman terputus.');
          await confirmed.put(entry);
          const intent = await pending.get(entry.id);
          if (!intent) continue;
          // A new local edit can arrive while the older body is in flight.
          const remaining = own
            ? equal(intent.record, entry.record) ? null : { ...intent, base: entry.record, conflict: null }
            : intent.legacyReview && !equal(intent.record, entry.record)
              ? { ...intent, conflict: { ...intent.conflict, remote: entry.record } }
              : mergePending(intent, entry.record);
          if (remaining) await pending.put(remaining);
          else await pending.delete(entry.id);
        }
        if (own) outbox = null;
      }
      if (page.cursor !== after) await save({ ...state, cursor: page.cursor, outbox });
      return true;
    });
  }

  return {
    view, initialize, mutate, resolve, prepare, acknowledge, reject, applyPage,
    ...(scopeKey === undefined ? {} : createScopedDrafts(db)),
    state: () => read(state => state),
    freezeRollback: sourceHash => write(async (state, { pending, save }) => {
      if (state.cursor === null) return 'uninitialized';
      if (state.sourceHash !== sourceHash || state.outbox || (await pending.count())) return 'blocked';
      await save({ ...state, retired: true });
      return 'reconciled';
    }),
    cachedFile: hash => db.get('files', hash),
    cacheFile: (hash, bytes) => db.put('files', bytes, hash),
    close: () => db.close(),
  };
}
