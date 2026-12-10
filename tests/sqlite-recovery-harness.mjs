// Isolated Node rehearsal only. Never pass an owner or active production database.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { inspectAttachmentRow } from '../src/native/sqlite-attachment-rows.js';
import { draftKey, readDraftEntry } from '../src/record-sync/draft-revision.js';
import { fileHashPattern, rawFileByteLimit } from '../shared/contracts/record-sync.js';

const tables = ['scope_tokens', 'record_rows', 'draft_rows', 'file_metadata', 'file_chunks'];
const chunkBytes = 64 * 1024;

function requireValid(condition, message) {
  if (!condition) throw Error(message);
}

function verifyFile(db, scope, hash, size) {
  requireValid(fileHashPattern.test(hash), 'Invalid recovery file hash');
  requireValid(
    Number.isInteger(size) && size >= 0 && size <= rawFileByteLimit,
    'Invalid recovery file size',
  );
  const digest = createHash('sha256');
  const chunks = db.prepare(
    'SELECT part,payload FROM file_chunks WHERE scope=? AND hash=? ORDER BY part',
  );
  let offset = 0;
  let part = 0;
  for (const row of chunks.iterate(scope, hash)) {
    requireValid(
      row.part === part &&
        offset < size &&
        row.payload instanceof Uint8Array &&
        row.payload.byteLength === Math.min(chunkBytes, size - offset),
      'Invalid recovery file chunks',
    );
    digest.update(row.payload);
    offset += row.payload.byteLength;
    part++;
  }
  requireValid(offset === size && digest.digest('hex') === hash, 'Recovery file checksum mismatch');
}

// Audit a staging copy, not an arbitrary uploaded SQLite file. Scope allowlist
// is an integrity assertion for the test fixture, not user authentication.
export function auditRecovery(path, expectedScopes) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec('BEGIN');
    requireValid(
      db.prepare('PRAGMA user_version').get().user_version === 3,
      'Unsupported recovery schema',
    );
    const integrity = db.prepare('PRAGMA integrity_check').all();
    requireValid(
      integrity.length === 1 && integrity[0].integrity_check === 'ok',
      'Recovery database integrity failure',
    );
    requireValid(!db.prepare('PRAGMA foreign_key_check').get(), 'Recovery foreign key failure');
    const scopes = new Set();
    for (const table of tables) {
      for (const row of db.prepare('SELECT DISTINCT scope FROM ' + table).iterate()) {
        scopes.add(row.scope);
      }
    }
    requireValid(
      scopes.size === new Set(expectedScopes).size &&
        [...scopes].every((scope) => expectedScopes.includes(scope)),
      'Recovery scope mismatch',
    );
    const report = { scopes: scopes.size, records: 0, drafts: 0, files: 0, references: 0 };
    const fileSize = db.prepare('SELECT size FROM file_metadata WHERE scope=? AND hash=?');
    function inspect(scope, payload) {
      const { value, references } = inspectAttachmentRow(payload);
      for (const [, , hash] of references) {
        requireValid(fileSize.get(scope, hash), 'Missing recovery attachment');
        report.references++;
      }
      return value;
    }
    for (const row of db.prepare('SELECT * FROM record_rows').iterate()) {
      const value = inspect(row.scope, row.payload);
      requireValid(
        row.row_key.length > 0 &&
          row.row_key.length <= 4096 &&
          value &&
          typeof value === 'object' &&
          (row.bucket === 'meta' ? row.row_key === 'state' : value.id === row.row_key),
        'Invalid recovery record identity',
      );
      report.records++;
    }
    for (const row of db.prepare('SELECT * FROM draft_rows').iterate()) {
      requireValid(
        draftKey(row.draft_key.slice('draft-v1:'.length)) === row.draft_key,
        'Invalid recovery draft key',
      );
      requireValid(readDraftEntry(inspect(row.scope, row.payload)), 'Invalid recovery draft');
      report.drafts++;
    }
    for (const row of db.prepare('SELECT * FROM file_metadata').iterate()) {
      verifyFile(db, row.scope, row.hash, row.size);
      report.files++;
    }
    const orphan = db.prepare(
      'SELECT 1 FROM file_chunks c LEFT JOIN file_metadata m ON c.scope=m.scope AND c.hash=m.hash WHERE m.hash IS NULL LIMIT 1',
    );
    requireValid(!orphan.get(), 'Recovery chunk without metadata');
    db.exec('COMMIT');
    return report;
  } finally {
    db.close();
  }
}

// A new private test directory ensures no existing backup is replaced.
// VACUUM INTO reads a consistent committed SQLite snapshot, including WAL.
// The result is returned only after auditing; failures remove only this copy.
export function createRecoverySnapshot(db, parent, expectedScopes) {
  const directory = mkdtempSync(join(parent, 'recovery-'));
  const path = join(directory, 'snapshot.sqlite');
  try {
    db.prepare('VACUUM INTO ?').run(path);
    const report = auditRecovery(path, expectedScopes);
    return { path, report };
  } catch (error) {
    rmSync(directory, { recursive: true, force: true });
    throw error;
  }
}
