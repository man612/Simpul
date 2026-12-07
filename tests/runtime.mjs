import { randomUUID } from 'node:crypto';
import { access } from 'node:fs/promises';
import { createApp } from '../server/app.mjs';

export function memoryWorkspace() {
  let row = { id: 'local', revision: 0, data: [], updatedAt: new Date(0) };
  return {
    database: 'memory-fixture',
    ping: async () => {},
    read: async () => row,
    async write(revision, data) {
      if (revision !== row.revision) return;
      row = { ...row, revision: revision + 1, data, updatedAt: new Date() };
      return row;
    },
  };
}

export async function startTestApp(workspace, data) {
  await access(new URL('../dist/index.html', import.meta.url)).catch(() => {
    throw new Error('Missing dist/index.html. Run npm run build first.');
  });
  const row = await workspace.read();
  if (row.revision !== 0 || row.data.length !== 0) {
    throw new Error('Test workspace must start empty at revision 0.');
  }
  if (data.length) await workspace.write(0, data);

  const token = randomUUID();
  const app = await createApp(workspace);
  app.get('/api/test-instance', (request, reply) =>
    request.headers['x-simpul-test-token'] === token
      ? { isolated: true, database: workspace.database }
      : reply.code(404).send({ error: 'not found' }));
  try {
    const origin = await app.listen({ host: '127.0.0.1', port: 0 });
    return { app, origin, token, database: workspace.database };
  } catch (error) {
    await app.close();
    throw error;
  }
}
