import Fastify from 'fastify';
import staticPlugin from '@fastify/static';
import { fileURLToPath } from 'node:url';
import { recordSyncRoutes } from './record-sync-api.mjs';
import { workspaceBodyLimit, workspaceRecordLimit } from './workspace-limits.mjs';

export async function createApp(workspace, { logger = false, recordSync, staticRoot } = {}) {
  const app = Fastify({ logger, bodyLimit: workspaceBodyLimit });
  app.get('/api/health', async () => {
    await workspace.ping();
    return { ok: true, database: workspace.database };
  });
  const workspaceMode = () => recordSync ? recordSync.mode() : { mode: 'legacy' };
  app.get('/api/workspace/mode', async (_request, reply) =>
    reply.header('Cache-Control', 'no-store').send(await workspaceMode()));
  app.get('/api/workspace', async (request, reply) => {
    if ((await workspaceMode()).mode === 'records') {
      return reply.code(409).send({ error: 'workspace-in-record-mode' });
    }
    const row = await workspace.read();
    return reply.header('Cache-Control', 'no-store').send(row);
  });
  app.put('/api/workspace', {
    schema: {
      body: {
        type: 'object',
        required: ['revision', 'data'],
        additionalProperties: false,
        properties: {
          revision: { type: 'integer', minimum: 0 },
          data: {
            type: 'array',
            maxItems: workspaceRecordLimit,
            items: {
              type: 'object',
              required: ['id', 'kind', 'name'],
              properties: { id: { type: 'string' }, kind: { type: 'string' }, name: { type: 'string' } },
            },
          },
        },
      },
    },
  }, async ({ body: { revision, data } }, reply) => {
    if (new Set(data.map(record => record.id)).size !== data.length) {
      return reply.code(400).send({ error: 'duplicate id' });
    }
    if ((await workspaceMode()).mode === 'records') {
      return reply.code(409).send({ error: 'workspace-in-record-mode' });
    }
    try {
      const row = await workspace.write(revision, data);
      if (!row) return reply.code(409).send({ error: 'revision conflict' });
      return reply.header('Cache-Control', 'no-store').send(row);
    } catch (error) {
      // The database fence also covers transactions that raced the mode check.
      if (error.message !== 'workspace-in-record-mode' && error.cause?.message !== 'workspace-in-record-mode') throw error;
      return reply.code(409).send({ error: 'workspace-in-record-mode' });
    }
  });
  if (recordSync) await app.register(recordSyncRoutes, { repository: recordSync });
  await app.register(staticPlugin, { root: staticRoot ?? fileURLToPath(new URL('../dist', import.meta.url)) });
  app.setNotFoundHandler((request, reply) => request.url.startsWith('/api/')
    ? reply.code(404).send({ error: 'not found' })
    : reply.sendFile('index.html'));
  return app;
}
