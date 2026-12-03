import Fastify from 'fastify';
import staticPlugin from '@fastify/static';
import { fileURLToPath } from 'node:url';

export async function createApp(workspace, { logger = false } = {}) {
  const app = Fastify({ logger, bodyLimit: 25 * 1024 * 1024 });
  app.get('/api/health', async () => {
    await workspace.ping();
    return { ok: true, database: workspace.database };
  });
  app.get('/api/workspace', async (request, reply) => {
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
            maxItems: 20000,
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
    const row = await workspace.write(revision, data);
    if (!row) return reply.code(409).send({ error: 'revision conflict' });
    return reply.header('Cache-Control', 'no-store').send(row);
  });
  await app.register(staticPlugin, { root: fileURLToPath(new URL('../dist', import.meta.url)) });
  app.setNotFoundHandler((request, reply) => request.url.startsWith('/api/')
    ? reply.code(404).send({ error: 'not found' })
    : reply.sendFile('index.html'));
  return app;
}
