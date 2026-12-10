import { fileByteLimit, maxBatchSize, RecordSyncError } from './record-sync.mjs';

import { operation } from './record-sync/http-schema.mjs';
import { maxCounter } from './record-sync/limits.mjs';

export async function recordSyncRoutes(app, { repository, repositoryFor = () => repository }) {
  const endpoint = run => async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    try {
      return await run(request, reply, repositoryFor(request));
    } catch (error) {
      if (!(error instanceof RecordSyncError)) throw error;
      return reply.code(error.statusCode).send(error.detail);
    }
  };

  const split = request => request.query.files === 'separate';
  const fileMode = { type: 'string', enum: ['separate'] };
  app.get('/api/records/snapshot', {
    schema: { querystring: { type: 'object', properties: { files: fileMode } } },
  }, endpoint((request, _reply, repository) => repository.snapshot(split(request))));
  app.get('/api/records/item', {
    schema: {
      querystring: {
        type: 'object',
        required: ['id'],
        additionalProperties: false,
        properties: { id: { type: 'string', minLength: 1 }, files: fileMode },
      },
    },
  }, endpoint((request, _reply, repository) => repository.readRecord(request.query.id, split(request))));
  app.get('/api/records/changes', {
    schema: {
      querystring: {
        type: 'object',
        required: ['after'],
        additionalProperties: false,
        properties: {
          files: fileMode,
          after: { type: 'integer', minimum: 0, maximum: maxCounter },
          limit: { type: 'integer', minimum: 1, maximum: maxBatchSize, default: 20 },
        },
      },
    },
  }, endpoint((request, _reply, repository) => repository.changesSince(request.query.after, request.query.limit, split(request))));
  app.post('/api/records/operations', { schema: { body: operation } },
    endpoint(({ body }, _reply, repository) => repository.apply(body)));

  const files = '/api/records/files/:hash';
  const hash = { type: 'string', pattern: '^[a-f0-9]{64}$' };
  const params = { type: 'object', required: ['hash'], properties: { hash } };
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: fileByteLimit },
    (_request, buffer, done) => done(null, buffer));
  app.head(files, { schema: { params } }, endpoint(async ({ params }, reply, repository) => {
    await repository.file(params.hash, 'head');
    return reply.code(204).send();
  }));
  app.put(files, {
    bodyLimit: fileByteLimit,
    schema: { params, headers: { type: 'object', required: ['x-simpul-source'], properties: { 'x-simpul-source': hash } } },
  }, endpoint(async ({ params, body, headers }, reply, repository) => {
    await repository.upload(params.hash, body, headers['x-simpul-source']);
    return reply.code(204).send();
  }));
  app.get(files, { schema: { params }, exposeHeadRoute: false }, endpoint(async ({ params }, reply, repository) => {
    const bytes = await repository.file(params.hash, 'raw');
    return reply.header('X-Content-Type-Options', 'nosniff')
      .header('Content-Disposition', 'attachment').type('application/octet-stream').send(bytes);
  }));
  app.get(files + '/thumbnail', { schema: { params } }, endpoint(async ({ params }, reply, repository) => {
    const bytes = await repository.file(params.hash, 'thumbnail');
    return reply.header('X-Content-Type-Options', 'nosniff').type('image/webp').send(bytes);
  }));
}
