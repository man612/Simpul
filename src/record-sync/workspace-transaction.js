const stores = ['confirmed', 'pending', 'meta'];
const empty = { cursor: null, sourceHash: null, sequence: 0, outbox: null };

export async function transact(db, mode, run) {
  const tx = db.transaction(stores, mode);
  const meta = tx.objectStore('meta');
  try {
    const state = (await meta.get('state')) ?? empty;
    const result = await run(state, {
      confirmed: tx.objectStore('confirmed'),
      pending: tx.objectStore('pending'),
      save: (next) => meta.put(next, 'state'),
    });
    await tx.done;
    return result;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      /* The transaction already failed. */
    }
    await tx.done.catch(() => {});
    throw error;
  }
}
