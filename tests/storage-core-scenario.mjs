// Shared scenario executes unchanged in Node SQLite and browser IndexedDB.
export async function runStorageCoreScenario(open) {
  const record = { id: 'r', kind: 'note', name: 'Base', opaque: { a: [0, false, null] } };
  const sourceHash = 'parity-source';
  const trace = [];
  let store = await open();
  const page = (cursor, record) => ({
    sourceHash,
    cursor,
    head: cursor,
    batches: [{ cursor, changes: [{ id: 'r', position: 0, version: cursor + 1, record }] }],
  });
  async function capture(label) {
    const state = await store.state();
    const view = await store.view();
    // UUIDs are independently random; replay identity itself is checked below.
    if (state.outbox) state.outbox = { ...state.outbox, operationId: 'opaque-operation-id' };
    trace.push({ label, state, view });
  }
  try {
    await store.initialize({
      sourceHash,
      cursor: 0,
      records: [{ id: 'r', position: 0, version: 1, record }],
    });
    await capture('initialized');
    await store.mutate((rows) => rows.map((r) => ({ ...r, name: 'Sent' })));
    const sent = await store.prepare(0);
    await capture('prepared');
    await store.mutate((rows) => rows.map((r) => ({ ...r, name: 'Newer' })));
    await store.close();
    store = await open();
    if ((await store.state()).outbox.operationId !== sent.operationId)
      throw Error('Replay ID changed after reopen');
    await capture('reopened');
    await store.acknowledge(sent.operationId, { cursor: 1 });
    await store.applyPage(0, page(1, sent.changes[0].record));
    await capture('acknowledged');
    await store.applyPage(1, page(2, { ...record, name: 'Remote', notes: 'remote-only' }));
    await capture('conflict');
    await store.resolve('r', 'local');
    await capture('resolved');
    const next = await store.prepare(2);
    if (next.operationId === sent.operationId || next.changes[0].expectedVersion !== 3)
      throw Error('Invalid next operation');
    await store.acknowledge(next.operationId, { cursor: 3 });
    await store.applyPage(2, page(3, next.changes[0].record));
    await capture('clean');
    if ((await store.freezeRollback(sourceHash)) !== 'reconciled')
      throw Error('Expected clean rollback fence');
    await capture('retired');
    return trace;
  } finally {
    await store.close();
  }
}
