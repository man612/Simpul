import pg from 'pg';
import { createApp } from './app.mjs';
import { postgresWorkspace } from './postgres-workspace.mjs';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const app = await createApp(await postgresWorkspace(pool), { logger: true });
await app.listen({ host: '0.0.0.0', port: 4290 });
