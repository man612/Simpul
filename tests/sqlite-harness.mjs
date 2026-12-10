// Test-only Node SQLite driver for the exact SQL asset used by Android.
// No native addon, network, owner database or production selection.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomUUID, createHash } from 'node:crypto';
const sql = JSON.parse(
  readFileSync(
    new URL('../android/app/src/main/assets/simpul-record-sql-v3.json', import.meta.url),
    'utf8',
  ),
);
export function openSqliteHarness(path, scope) {
  const db = new DatabaseSync(path);
  function transaction(run) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = run();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      try {
        db.exec('ROLLBACK');
      } catch {}
      throw error;
    }
  }
  try {
    transaction(() => {
      const version = db.prepare('PRAGMA user_version').get().user_version;
      if (version === 0) {
        for (const query of sql.schema) db.exec(query);
        db.exec('PRAGMA user_version = ' + sql.version);
      } else {
        if (version < 1 || version > sql.version) throw Error('Unsupported SQLite schema');
        for (let current = version; current < sql.version; current++) {
          for (const query of sql['upgradeFrom' + current]) db.exec(query);
          db.exec('PRAGMA user_version=' + (current + 1));
        }
      }
    });
  } catch (error) {
    db.close();
    throw error;
  }
  const token = () => db.prepare(sql.token).get(scope)?.token ?? null;
  const readDraft = (key) => db.prepare(sql.draftRead).get(scope, key)?.payload ?? null;

  const chunkBytes = 64 * 1024;
  const maxBytes = 25 * 1024 * 1024;
  const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const checkHash = (hash) => {
    if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash))
      throw Error('Invalid attachment hash');
  };
  function readInside(hash) {
    const size = db.prepare(sql.fileSize).get(scope, hash)?.size;
    if (!Number.isInteger(size) || size < 0 || size > maxBytes) return null;
    const bytes = new Uint8Array(size);
    let offset = 0,
      part = 0;
    for (const row of db.prepare(sql.fileChunks).iterate(scope, hash)) {
      if (
        row.part !== part++ ||
        offset >= size ||
        !(row.payload instanceof Uint8Array) ||
        row.payload.byteLength !== Math.min(chunkBytes, size - offset)
      )
        return null;
      bytes.set(row.payload, offset);
      offset += row.payload.byteLength;
    }
    return offset === size && digest(bytes) === hash ? bytes : null;
  }

  return {
    readFile: (hash) => {
      checkHash(hash);
      return transaction(() => readInside(hash));
    },
    writeFile: (hash, source) => {
      checkHash(hash);
      if (!(source instanceof Uint8Array) || source.byteLength > maxBytes)
        throw Error('Invalid attachment size');
      const bytes = Uint8Array.from(source);
      if (digest(bytes) !== hash) throw Error('Attachment checksum mismatch');
      return transaction(() => {
        if (readInside(hash) !== null) return;
        db.prepare(sql.fileClearChunks).run(scope, hash);
        db.prepare(sql.filePutSize).run(scope, hash, bytes.byteLength);
        for (let offset = 0, part = 0; offset < bytes.length; offset += chunkBytes, part++) {
          db.prepare(sql.filePutChunk).run(
            scope,
            hash,
            part,
            bytes.subarray(offset, offset + chunkBytes),
          );
        }
      });
    },
    readDraft,
    commitDraft: (key, expected, payload) =>
      transaction(() => {
        if (readDraft(key) !== expected) return false;
        db.prepare(sql.draftPut).run(scope, key, payload);
        return true;
      }),
    snapshot: () =>
      transaction(() => ({
        token: token(),
        rows: db
          .prepare(sql.rows)
          .all(scope)
          .map(({ bucket, row_key, payload }) => ({ bucket, key: row_key, payload })),
      })),
    commit: (expected, changes) =>
      transaction(() => {
        if (token() !== expected) return false;
        for (const change of changes) {
          if (change.op === 'put')
            db.prepare(sql.put).run(scope, change.bucket, change.key, change.payload);
          else if (change.op === 'delete')
            db.prepare(sql.remove).run(scope, change.bucket, change.key);
          else throw Error('Invalid operation');
        }
        db.prepare(sql.setToken).run(scope, randomUUID());
        return true;
      }),
    close: () => db.close(),
    // Tests only, for actual SQLite failure injection and schema guard.
    db,
  };
}
