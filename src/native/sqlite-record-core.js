import { createLocalEdits } from '../record-sync/local-edits.js';
import { createReplicationState } from '../record-sync/replication-state.js';
import { packRow, unpackRow } from './sqlite-row-codec.js';
import { createAttachmentRows } from './sqlite-attachment-rows.js';
import { createSqliteDrafts } from './sqlite-drafts.js';
import { createSqliteFileCache } from './sqlite-file-cache.js';

const empty = () => ({ cursor: null, sourceHash: null, sequence: 0, outbox: null });
const buckets = ['confirmed', 'pending', 'meta'];
function validKey(bucket, key) {
  return (
    buckets.includes(bucket) &&
    typeof key === 'string' &&
    key.length > 0 &&
    key.length <= 4096 &&
    (bucket !== 'meta' || key === 'state')
  );
}
// Driver is already bound to a trusted stable scope. Snapshot and commit each
// run in one SQLite transaction. No SQL or credentials cross this interface.
// No automatic retry: a caller's mutation callback must not run twice.
export function createSqliteRecordCore(driver) {
  const cache = createSqliteFileCache(driver);
  async function transact(mode, run) {
    const rows = createAttachmentRows(cache);
    const snapshot = await driver.snapshot();
    if (
      !snapshot ||
      !Array.isArray(snapshot.rows) ||
      !(snapshot.token === null || (typeof snapshot.token === 'string' && snapshot.token.length))
    )
      throw Error('Invalid SQLite snapshot');
    const maps = Object.fromEntries(buckets.map((bucket) => [bucket, new Map()]));
    const changes = new Map();
    for (const { bucket, key, payload } of snapshot.rows) {
      if (!validKey(bucket, key) || maps[bucket].has(key))
        throw Error('Invalid SQLite row identity');
      const value = await rows.decode(payload);
      if (!value || typeof value !== 'object' || (bucket !== 'meta' && value.id !== key))
        throw Error('Invalid SQLite row value');
      maps[bucket].set(key, value);
    }
    function access(bucket) {
      const map = maps[bucket];
      const put = async (value, key = value?.id, add = false) => {
        if (
          mode !== 'readwrite' ||
          !validKey(bucket, key) ||
          !value ||
          typeof value !== 'object' ||
          (bucket !== 'meta' && value.id !== key) ||
          (add && map.has(key))
        )
          throw Error('Invalid SQLite write');
        const packed = packRow(value);
        map.set(key, unpackRow(packed));
        changes.set(JSON.stringify([bucket, key]), { op: 'put', bucket, key, packed });
      };
      return {
        get: async (key) => structuredClone(map.get(key)),
        getAll: async () => structuredClone([...map.values()]),
        count: async () => map.size,
        put,
        add: (value) => put(value, value?.id, true),
        delete: async (key) => {
          if (mode !== 'readwrite' || !validKey(bucket, key)) throw Error('Invalid SQLite delete');
          map.delete(key);
          changes.set(JSON.stringify([bucket, key]), { op: 'delete', bucket, key });
        },
      };
    }
    const meta = access('meta');
    const result = await run((await meta.get('state')) ?? empty(), {
      confirmed: access('confirmed'),
      pending: access('pending'),
      save: (next) => meta.put(next, 'state'),
    });
    if (changes.size) {
      const prepared = [];
      for (const { packed, ...change } of changes.values()) {
        prepared.push(
          change.op === 'put' ? { ...change, payload: await rows.encodePacked(packed) } : change,
        );
      }
      // All payloads validated before file writes; publish references only
      // after the file commits. Stale record commits retain orphan files.
      await rows.flush();
      if (!(await driver.commit(snapshot.token, prepared))) {
        throw Object.assign(Error('SQLite workspace changed; reload and retry explicitly'), {
          code: 'sqlite-stale',
        });
      }
    }
    return result;
  }
  const read = (run) => transact('readonly', run);
  const write = (run) => transact('readwrite', run);
  return {
    ...createLocalEdits({ read, write }),
    ...createReplicationState(write),
    ...createSqliteDrafts(driver, cache),
    ...cache,
    state: () => read((state) => state),
    freezeRollback: (sourceHash) =>
      write(async (state, { pending, save }) => {
        if (state.cursor === null) return 'uninitialized';
        if (state.sourceHash !== sourceHash || state.outbox || (await pending.count()))
          return 'blocked';
        await save({ ...state, retired: true });
        return 'reconciled';
      }),
    close: () => driver.close(),
  };
}
