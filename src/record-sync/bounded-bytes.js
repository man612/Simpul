// Bound decoded response bytes, not a possibly missing/misleading length header.
// Fetch may already allocate a chunk; this is a per-file consumption bound,
// not a total browser-memory or aggregate workspace quota.
export async function readBoundedBytes(response, limit, signal) {
  signal?.throwIfAborted();
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal?.addEventListener('abort', cancel, { once: true });
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      if (!(value instanceof Uint8Array)) throw new Error('Isi lampiran tidak valid.');
      size += value.byteLength;
      if (size > limit) throw new Error('Lampiran terlalu besar.');
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal?.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}
