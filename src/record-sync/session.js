import { createRecordApi } from './record-api.js';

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

async function fetchFile(path, options) {
  return fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(12000), ...options });
}

export const recordApi = createRecordApi(request, fetchFile);

export async function syncRecords(store, api = recordApi, loadLegacy) {
  const initial = await store.state();
  if (initial.retired) throw new Error('workspace-in-legacy-mode');
  if (initial.cursor === null) {
    const snapshot = await api.snapshot(store);
    await store.initialize(snapshot, loadLegacy ? await loadLegacy() : null);
  }

  for (let step = 0; step < 100; step++) {
    const { cursor, outbox, retired } = await store.state();
    if (retired) throw new Error('workspace-in-legacy-mode');
    if (outbox && outbox.receipt === null) {
      try {
        // Scoped rehearsal checks generation before any replay upload. The server
        // remains authoritative and must fence PUT/POST against restore races.
        if (api.verifySource) await api.verifySource(cursor, outbox.sourceHash);
        const receipt = await api.push(outbox, store);
        await store.acknowledge(outbox.operationId, receipt);
      } catch (error) {
        if (error.status !== 409 || error.message !== 'record-version-conflict') throw error;
        await store.reject(outbox.operationId);
      }
      continue;
    }

    const page = await api.feed(cursor, store);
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
