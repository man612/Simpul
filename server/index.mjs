import pg from 'pg';
import { createApp } from './app.mjs';
import { postgresRecordSync } from './record-sync.mjs';
import { postgresWorkspace } from './postgres-workspace.mjs';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const workspace = await postgresWorkspace(pool);
const { rows: [schema] } = await pool.query("SELECT to_regclass('workspace_record_state') IS NOT NULL AS installed");
const recordSync = schema.installed ? postgresRecordSync(pool) : undefined;
const app = await createApp(workspace, { logger: true, recordSync });
await app.listen({ host: '0.0.0.0', port: 4290 });
