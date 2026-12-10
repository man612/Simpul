import { fileHashPattern, rawFileByteLimit } from '../../shared/contracts/record-sync.js';
import { sha256 } from '../record-sync/file-transport.js';

function validateHash(hash) {
  if (typeof hash !== 'string' || !fileHashPattern.test(hash))
    throw Error('Invalid attachment hash');
}
function validBytes(bytes) {
  return bytes instanceof Uint8Array && bytes.byteLength <= rawFileByteLimit;
}
// Driver is scope-bound. Missing/corrupt bytes are cache misses; failed
// repair never removes prior bytes. No file paths or arbitrary SQL exposed.
export function createSqliteFileCache(driver) {
  return {
    async cachedFile(hash) {
      validateHash(hash);
      const bytes = await driver.readFile(hash);
      if (!validBytes(bytes) || (await sha256(bytes)) !== hash) return undefined;
      return bytes;
    },
    async cacheFile(hash, source) {
      validateHash(hash);
      if (!validBytes(source)) throw Error('Invalid attachment size');
      const bytes = Uint8Array.from(source);
      if ((await sha256(bytes)) !== hash) throw Error('Attachment checksum mismatch');
      await driver.writeFile(hash, bytes);
    },
  };
}
