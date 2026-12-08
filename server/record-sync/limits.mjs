import { batchLimit } from '../../shared/contracts/record-sync.js';
import { workspaceBodyLimit } from '../workspace-limits.mjs';

export const workspaceId = 'local';
export const maxCounter = 2147483647;
export const maxBatchSize = batchLimit;
export const fileByteLimit = workspaceBodyLimit;
export const feedByteBudget = 4 * 1024 * 1024;
