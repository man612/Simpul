async function request(path, options) {
  const reply = await fetch('/api/records/' + path, {
    cache: 'no-store', signal: AbortSignal.timeout(12000), ...options,
  });
  if (!reply.ok) {
    const body = await reply.json().catch(() => ({}));
    throw Object.assign(new Error(body.error || 'Server tidak tersedia'), { status: reply.status });
  }
  return reply.json();
}

export const recordApi = {
  snapshot: () => request('snapshot'),
  feed: after => request('changes?after=' + after),
  push: ({ operationId, sourceHash, changes }) => request('operations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ operationId, sourceHash, changes }),
  }),
};

export async function syncRecords(store, api = recordApi) {
  if ((await store.state()).cursor === null) await store.initialize(await api.snapshot());

  for (let step = 0; step < 100; step++) {
    const { cursor, outbox } = await store.state();
    if (outbox && outbox.receipt === null) {
      try {
        const receipt = await api.push(outbox);
        await store.acknowledge(outbox.operationId, receipt);
      } catch (error) {
        if (error.status !== 409 || error.message !== 'record-version-conflict') throw error;
        await store.reject(outbox.operationId);
      }
      continue;
    }

    const page = await api.feed(cursor);
    if (outbox && outbox.receipt > page.head) throw new Error('Server belum memiliki perubahan yang diakui.');
    if (!(await store.applyPage(cursor, page)) || page.head > page.cursor) continue;
    if (!(await store.prepare(page.cursor))) {
      const latest = await store.state();
      if (latest.outbox || latest.cursor !== page.cursor) continue;
      return;
    }
  }
  throw new Error('Sinkronisasi akan dilanjutkan.');
}
