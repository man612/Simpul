import { maxBatchSize, RecordSyncError } from './record-sync.mjs';

const version = { type: 'integer', minimum: 1, maximum: 2147483647, nullable: true };
const record = {
  type: 'object',
  nullable: true,
  required: ['id', 'kind', 'name'],
  properties: {
    id: { type: 'string', minLength: 1 },
    kind: { type: 'string', minLength: 1 },
    name: { type: 'string' },
  },
  additionalProperties: true,
};
const operation = {
  type: 'object',
  required: ['operationId', 'changes'],
  additionalProperties: false,
  properties: {
    operationId: { type: 'string', minLength: 1, maxLength: 128 },
    sourceHash: { type: 'string', pattern: '^[a-f0-9]{64}$' },
    changes: {
      type: 'array',
      minItems: 1,
      maxItems: maxBatchSize,
      items: {
        type: 'object',
        required: ['id', 'expectedVersion', 'record'],
        additionalProperties: false,
        properties: { id: { type: 'string', minLength: 1 }, expectedVersion: version, record },
      },
    },
  },
};

export async function recordSyncRoutes(app, { repository }) {
  const endpoint = run => async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    try {
      return await run(request);
    } catch (error) {
      if (!(error instanceof RecordSyncError)) throw error;
      return reply.code(error.statusCode).send(error.detail);
    }
  };

  app.get('/api/records/snapshot', endpoint(() => repository.snapshot()));
  app.get('/api/records/item', {
    schema: {
      querystring: {
        type: 'object',
        required: ['id'],
        additionalProperties: false,
        properties: { id: { type: 'string', minLength: 1 } },
      },
    },
  }, endpoint(({ query }) => repository.readRecord(query.id)));
  app.get('/api/records/changes', {
    schema: {
      querystring: {
        type: 'object',
        required: ['after'],
        additionalProperties: false,
        properties: {
          after: { type: 'integer', minimum: 0, maximum: 2147483647 },
          limit: { type: 'integer', minimum: 1, maximum: maxBatchSize, default: 20 },
        },
      },
    },
  }, endpoint(({ query }) => repository.changesSince(query.after, query.limit)));
  app.post('/api/records/operations', { schema: { body: operation } },
    endpoint(({ body }) => repository.apply(body)));
}
