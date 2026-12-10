import { fileHashPattern } from '../../shared/contracts/record-sync.js';
import { filePath } from './file-transport.js';

// Temporary preview capability, never a shared persistent cache or entitlement.
export function createScopedPreview(fetchFile, signal) {
  const urls = new Set();
  const release = url => { if (urls.delete(url)) URL.revokeObjectURL(url); };
  signal.addEventListener('abort', () => { for (const url of urls) release(url); }, { once: true });
  return async function readThumbnail(hash) {
    signal.throwIfAborted();
    if (typeof hash !== 'string' || !fileHashPattern.test(hash)) throw new Error('Invalid thumbnail hash');
    const response = await fetchFile(filePath(hash) + '/thumbnail');
    signal.throwIfAborted();
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('Thumbnail unavailable');
    if (response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'image/webp') {
      throw new Error('Invalid thumbnail type');
    }
    // Server emits at most 320px WebP. Bound the consumed body even if length is absent.
    const limit = 1024 * 1024;
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Missing thumbnail body');
    const chunks = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        signal.throwIfAborted();
        if (done) break;
        size += value.byteLength;
        if (size > limit) throw new Error('Thumbnail too large');
        chunks.push(value);
      }
    } catch (error) {
      // A stream may ignore cancellation; do not delay propagation.
      void reader.cancel().catch(() => {});
      throw error;
    } finally {
      reader.releaseLock();
    }
    if (!size) throw new Error('Empty thumbnail');
    signal.throwIfAborted();
    const url = URL.createObjectURL(new Blob(chunks, { type: 'image/webp' }));
    urls.add(url);
    return Object.freeze({ url, release: () => release(url) });
  };
}
