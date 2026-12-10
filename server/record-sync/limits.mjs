import { batchLimit, rawFileByteLimit } from '../../shared/contracts/record-sync.js';

export const workspaceId = 'local';
export const maxCounter = 2147483647;
export const maxBatchSize = batchLimit;
export const fileByteLimit = rawFileByteLimit;
export const feedByteBudget = 4 * 1024 * 1024;
