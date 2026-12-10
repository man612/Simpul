// Test-only Node SQLite driver for the exact SQL asset used by Android.
// No native addon, network, owner database or production selection.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const sql = JSON.parse(
  readFileSync(
    new URL('../android/app/src/main/assets/simpul-record-sql-v1.json', import.meta.url),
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
      } else if (version !== sql.version) throw Error('Unsupported SQLite schema');
    });
  } catch (error) {
    db.close();
    throw error;
  }
  const token = () => db.prepare(sql.token).get(scope)?.token ?? null;
  return {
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
