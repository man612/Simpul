import pg from 'pg';
import { postgresRecordSync } from '../server/record-sync.mjs';
import { installRecordSyncSchema } from '../server/record-sync-schema.mjs';

const [command, value, hash, ...extra] = process.argv.slice(2);
const counter = Number(value);
const counterValid = /^\d+$/.test(value ?? '') && Number.isSafeInteger(counter) && counter <= 2147483647;
const valid = !extra.length && (command === 'status' && value === undefined
  || command === 'stage' && counterValid && hash === undefined
  || ['activate', 'rollback'].includes(command) && counterValid && /^[a-f0-9]{64}$/.test(hash ?? ''));
if (!valid || !process.env.DATABASE_URL) {
  throw new Error('Supply DATABASE_URL and use: status | stage REVISION | activate REVISION HASH | rollback CURSOR HASH');
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  const repository = postgresRecordSync(pool);
  let result;
  if (command === 'stage') {
    await installRecordSyncSchema(pool);
    result = await repository.stage(counter);
  } else if (command === 'activate') result = await repository.activate(counter, hash);
  else if (command === 'rollback') result = await repository.rollback(counter, hash);
  else {
    const { rows: [schema] } = await pool.query("SELECT to_regclass('workspace_record_state') IS NOT NULL AS installed");
    if (!schema.installed) {
      const { rows: [workspace] } = await pool.query("SELECT revision FROM workspace WHERE id = 'local'");
      result = { mode: 'legacy', revision: workspace.revision, staged: false };
    } else {
      const { rows: [stage] } = await pool.query(`
        SELECT state.source_revision AS "sourceRevision", state.source_hash AS "sourceHash", state.cursor, state.retired,
               workspace.revision
        FROM workspace LEFT JOIN workspace_record_state state ON workspace.id = state.workspace_id
        WHERE workspace.id = 'local'
      `);
      result = { ...await repository.mode(), ...stage };
    }
  }
  if (result.report) {
    const { counts, links, issues } = result.report;
    result.report = { counts, links: links.length, issues: issues.length };
  }
  console.log(JSON.stringify(result, null, 2));
} finally {
  await pool.end();
}
