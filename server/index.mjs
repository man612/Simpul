import pg from 'pg';
import { readServerConfig } from './config.mjs';
import { startRuntime } from './runtime.mjs';

async function main() {
  let config;
  try {
    config = readServerConfig(process.env);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }

  try {
    const pool = new pg.Pool({ connectionString: config.databaseUrl });
    pool.on('error', () => console.error('Database idle connection failed.'));
    const runtime = await startRuntime(pool, config);
    // Wildcard is needed inside the local Podman container. The host mapping
    // must remain loopback-only: this API has no authentication yet.
    if (config.host === '0.0.0.0') console.warn('Unauthenticated local API: publish only to loopback; never expose publicly.');
    const shutdown = () => {
      void runtime.close().catch(() => {
        console.error('Server shutdown failed.');
        process.exitCode = 1;
      });
    };
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
  } catch {
    // Never print raw connection configuration or provider error objects.
    console.error('Server startup failed. Check local database availability, configuration and port.');
    process.exitCode = 1;
  }
}

await main();
