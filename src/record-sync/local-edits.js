import { equal, resolveRecord } from '../sync-merge.js';
import { reconcileLegacy } from './legacy-reconcile.js';
import { editIntents, workspaceView } from './model.js';

export function createLocalEdits({ read, write }) {
  function view() {
    return read(async (state, { confirmed, pending }) => {
      const [records, intents] = await Promise.all([confirmed.getAll(), pending.getAll()]);
      return {
        ready: state.cursor !== null,
        data: workspaceView(records, intents),
        dirty: Boolean(intents.length || state.outbox),
        conflicts: intents.flatMap((intent) => (intent.conflict ? [intent.conflict] : [])),
      };
    });
  }

  function initialize(snapshot, legacy = null) {
    return write(async (state, { confirmed, pending, save }) => {
      // A second tab may have downloaded the same initial snapshot.
      if (state.cursor !== null) return;
      if (
        !Number.isSafeInteger(snapshot.cursor) ||
        snapshot.cursor < 0 ||
        typeof snapshot.sourceHash !== 'string' ||
        !snapshot.sourceHash
      ) {
        throw new Error('Data awal sinkronisasi tidak valid.');
      }
      const candidates = reconcileLegacy(legacy, snapshot);
      await Promise.all([
        ...snapshot.records.map((record) => confirmed.add(record)),
        ...candidates.map((intent) => pending.add(intent)),
        save({
          ...state,
          cursor: snapshot.cursor,
          sourceHash: snapshot.sourceHash,
          sequence: candidates.length,
        }),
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
        ...edits.writes.map((entry) => pending.put(entry)),
        ...edits.removals.map((id) => pending.delete(id)),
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

  return { view, initialize, mutate, resolve };
}
