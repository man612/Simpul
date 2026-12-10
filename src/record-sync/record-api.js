import { filePath, reconstructEntries, separateChanges } from './file-transport.js';
import { validateSnapshot, validateFeed } from './incoming-records.js';

export function createRecordApi(request, fetchFile) {
  const api = {
    async snapshot(store) {
      const response = await request('snapshot?files=separate');
      validateSnapshot(response);
      return {
        ...response,
        records: await reconstructEntries(response.records, store, api.readFile),
      };
    },
    async feed(after, store) {
      const response = await request('changes?files=separate&after=' + after);
      validateFeed(after, response);
      const batches = [];
      for (const batch of response.batches) {
        batches.push({
          ...batch,
          changes: await reconstructEntries(batch.changes, store, api.readFile),
        });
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
          if (!uploaded.ok)
            throw Object.assign(new Error('Lampiran belum berhasil diunggah.'), {
              status: uploaded.status,
            });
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
  return api;
}
