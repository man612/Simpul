import { filePath, reconstructEntries, separateChanges } from './file-transport.js';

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

export const recordApi = {
  async snapshot(store) {
    const response = await request('snapshot?files=separate');
    return { ...response, records: await reconstructEntries(response.records, store, recordApi.readFile) };
  },
  async feed(after, store) {
    const response = await request('changes?files=separate&after=' + after);
    const batches = [];
    for (const batch of response.batches) {
      batches.push({ ...batch, changes: await reconstructEntries(batch.changes, store, recordApi.readFile) });
    }
    return { ...response, batches };
  },
  async readFile(hash) {
    const reply = await fetchFile(filePath(hash));
    if (!reply.ok) throw new Error('Lampiran belum tersedia.');
    return new Uint8Array(await reply.arrayBuffer());
  },
  async push({ operationId, sourceHash, changes }, store) {
    const separated = await separateChanges(changes);
    for (const [hash, bytes] of separated.blobs) {
      const existing = await fetchFile(filePath(hash), { method: 'HEAD' });
      if (existing.status === 404) {
        const uploaded = await fetchFile(filePath(hash), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/octet-stream', 'X-Simpul-Source': sourceHash },
          body: bytes,
        });
        if (!uploaded.ok) throw Object.assign(new Error('Lampiran belum berhasil diunggah.'), { status: uploaded.status });
      } else if (!existing.ok) throw new Error('Status lampiran belum tersedia.');
      await store.cacheFile(hash, bytes);
    }
    return request('operations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationId, sourceHash, changes: separated.changes }),
    });
  },
};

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
