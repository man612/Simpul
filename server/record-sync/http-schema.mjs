import { maxBatchSize, maxCounter } from './limits.mjs';

const version = { type: 'integer', minimum: 1, maximum: maxCounter, nullable: true };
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
export const operation = {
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
        properties: {
          id: { type: 'string', minLength: 1 }, expectedVersion: version, record,
          files: { type: 'array', items: {
            type: 'object', required: ['field', 'hash', 'prefix'], additionalProperties: false,
            properties: {
              field: { enum: ['url', 'background', 'modelGLB'] },
              index: { type: 'integer', minimum: 0 },
              hash: { type: 'string', pattern: '^[a-f0-9]{64}$' },
              prefix: { type: 'string', maxLength: 1024 },
            },
          } },
        },
      },
    },
  },
};
