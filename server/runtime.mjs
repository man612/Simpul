import { createApp } from './app.mjs';
import { postgresRecordSync } from './record-sync.mjs';
import { postgresWorkspace } from './postgres-workspace.mjs';

// The caller transfers ownership of its pool. No connection or listen happens
// at module import, so composition and failure paths can be tested separately.
export async function startRuntime(pool, config, {
  workspaceFactory = postgresWorkspace,
  syncFactory = postgresRecordSync,
  appFactory = createApp,
} = {}) {
  let app;
  let closing;

  function close() {
    if (!closing) closing = (async () => {
      let failure;
      try { await app?.close(); } catch (error) { failure = error; }
      try { await pool.end(); } catch (error) { failure ??= error; }
      if (failure) throw failure;
    })();
    return closing;
  }

  try {
    const workspace = await workspaceFactory(pool);
    const { rows: [schema] } = await pool.query("SELECT to_regclass('workspace_record_state') IS NOT NULL AS installed");
    const recordSync = schema.installed ? syncFactory(pool) : undefined;
    app = await appFactory(workspace, { logger: true, recordSync });
    await app.listen({ host: config.host, port: config.port });
    return { app, close };
  } catch (error) {
    // Keep the original startup error even when cleanup also fails.
    await close().catch(() => {});
    throw error;
  }
}
