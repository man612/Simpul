import {
  base64PrefixPattern,
  fileHashPattern,
  rawFileByteLimit,
} from '../../shared/contracts/record-sync.js';
import { base64ToBytes, bytesToBase64, sha256 } from '../record-sync/file-transport.js';
import { parsePackedRow, serializePackedRow, unpackRow } from './sqlite-row-codec.js';

// Rehearsal-only format. A reference is an internal tagged node, never an
// object-shaped marker in user data. Keep small and noncanonical values intact.
export const inlineDataUrlLimit = 64 * 1024;
const encodedFileLimit = Math.ceil(rawFileByteLimit / 3) * 4;
const validPrefix = (prefix) =>
  typeof prefix === 'string' && prefix.length <= 1024 && base64PrefixPattern.test(prefix);

function visit(node, fn) {
  if (!Array.isArray(node)) throw Error('Invalid SQLite record payload');
  if (node[0] === 'a' && Array.isArray(node[1])) {
    for (const child of node[1]) visit(child, fn);
  } else if (node[0] === 'o' && Array.isArray(node[1])) {
    for (const pair of node[1]) {
      if (!Array.isArray(pair) || pair.length !== 2) {
        throw Error('Invalid SQLite record payload');
      }
      visit(pair[1], fn);
    }
  } else fn(node);
}

export function inspectAttachmentRow(payload) {
  const packed = parsePackedRow(payload);
  const references = [];
  // Validate every tag, object key and reference before any cache read.
  // The ordinary codec still rejects reference tags unless explicitly enabled.
  const value = unpackRow(packed, (node) => {
    const [, prefix, hash] = node;
    if (
      node.length !== 3 ||
      !validPrefix(prefix) ||
      typeof hash !== 'string' ||
      !fileHashPattern.test(hash)
    )
      throw Error('Invalid SQLite attachment reference');
    references.push(node);
    return null;
  });
  return { packed, references, value };
}

// One instance per logical operation. No persistent memoization, eviction or
// cross-scope cache. Files commit first; failed row CAS may leave orphan bytes.
// Never remove a blob here: it may also be referenced by another draft/outbox.
export function createAttachmentRows(cache) {
  const staged = new Map();
  const byBody = new Map();
  const decoded = new Map();
  async function encodePacked(packed) {
    const candidates = [];
    visit(packed, (node) => {
      if (node[0] === 'v' && typeof node[1] === 'string' && node[1].length > inlineDataUrlLimit) {
        candidates.push(node);
      }
    });
    for (const node of candidates) {
      const value = node[1];
      const comma = value.indexOf(',');
      const prefix = value.slice(0, comma + 1);
      if (!validPrefix(prefix)) continue;
      const body = value.slice(comma + 1);
      if (body.length > encodedFileLimit) throw Error('SQLite attachment exceeds size limit');
      let hash = byBody.get(body);
      if (hash === undefined) {
        const bytes = base64ToBytes(body);
        if (!bytes) continue;
        if (bytes.byteLength > rawFileByteLimit) {
          throw Error('SQLite attachment exceeds size limit');
        }
        hash = await sha256(bytes);
        byBody.set(body, hash);
        staged.set(hash, bytes);
      }
      node.splice(0, node.length, 'f', prefix, hash);
    }
    return serializePackedRow(packed);
  }
  async function decode(payload) {
    const { packed, references } = inspectAttachmentRow(payload);
    for (const node of references) {
      const [, prefix, hash] = node;
      if (!decoded.has(hash)) {
        const bytes = await cache.cachedFile(hash);
        if (!bytes)
          throw Object.assign(Error('SQLite attachment missing or corrupt'), {
            code: 'sqlite-file-missing',
          });
        decoded.set(hash, bytesToBase64(bytes));
      }
      node.splice(0, node.length, 'v', prefix + decoded.get(hash));
    }
    return unpackRow(packed);
  }
  async function flush() {
    for (const [hash, bytes] of staged) await cache.cacheFile(hash, bytes);
    staged.clear();
  }
  return { encodePacked, decode, flush };
}
