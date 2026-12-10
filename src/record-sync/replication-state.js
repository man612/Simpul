import { equal } from '../sync-merge.js';
import { mergePending } from './model.js';
import { validateFeed } from './incoming-records.js';

export function createReplicationState(write) {
  function prepare(after) {
    return write(async (state, { confirmed, pending, save }) => {
      if (state.retired || state.cursor !== after || state.outbox) return null;
      const intents = await pending.getAll();
      if (!intents.length || intents.some((intent) => intent.conflict)) return null;

      const firstGroup = intents.reduce((min, intent) => Math.min(min, intent.group), Infinity);
      const group = intents
        .filter((intent) => intent.group === firstGroup)
        .sort((a, b) => a.order - b.order);
      const changes = await Promise.all(
        group.map(async ({ id, record }) => ({
          id,
          expectedVersion: (await confirmed.get(id))?.version ?? null,
          record,
        })),
      );
      const outbox = {
        operationId: crypto.randomUUID(),
        sourceHash: state.sourceHash,
        changes,
        receipt: null,
      };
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
    validateFeed(after, page);
    return write(async (state, { confirmed, pending, save }) => {
      if (
        state.retired ||
        state.cursor !== after ||
        (state.outbox && state.outbox.receipt === null)
      )
        return false;
      if (page.sourceHash !== state.sourceHash) throw new Error('Sumber sinkronisasi berubah.');
      let outbox = state.outbox;
      for (const batch of page.batches) {
        const own = outbox?.receipt === batch.cursor;
        if (
          own &&
          !equal(
            outbox.changes,
            batch.changes.map(({ id, version, record }) => ({
              id,
              expectedVersion: version === 1 ? null : version - 1,
              record,
            })),
          )
        ) {
          throw new Error('Isi perubahan berbeda dari tanda terima.');
        }
        for (const entry of batch.changes) {
          const prior = await confirmed.get(entry.id);
          if (entry.version !== (prior?.version ?? 0) + 1)
            throw new Error('Versi rekaman terputus.');
          if (prior && entry.position !== prior.position)
            throw new Error('Posisi rekaman berubah.');
          await confirmed.put(entry);
          const intent = await pending.get(entry.id);
          if (!intent) continue;
          // A new local edit can arrive while the older body is in flight.
          const remaining = own
            ? equal(intent.record, entry.record)
              ? null
              : { ...intent, base: entry.record, conflict: null }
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

  return { prepare, acknowledge, reject, applyPage };
}
