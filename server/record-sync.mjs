import {
  workspaceId as localWorkspaceId,
  maxBatchSize,
  fileByteLimit,
} from './record-sync/limits.mjs';
import { RecordSyncError } from './record-sync/errors.mjs';
import { workspaceFor } from './record-sync/queries.mjs';
import { postgresIdentity } from './identity/postgres-identity.mjs';
import { createWorkspaceAccess } from './identity/workspace-access.mjs';
import { createAuthorityOperations } from './record-sync/authority-operations.mjs';
import { createRecordReads } from './record-sync/record-reads.mjs';
import { createRecordWrites } from './record-sync/record-writes.mjs';
import { createAttachmentOperations } from './record-sync/attachment-operations.mjs';

// Keep existing repository and error exports stable for routes, scripts and tests.
export { RecordSyncError, maxBatchSize, fileByteLimit };

export function postgresRecordSync(pool, { rehearsal = false } = {}) {
  return recordSyncForWorkspace(pool, localWorkspaceId, rehearsal);
}

// Server-only rehearsal. Never register this in the existing local routes.
// The principal must come from trusted verification, never request JSON.
// No default workspace, local data auto-claim, or administrative capabilities.
export function postgresScopedRecordSyncForRehearsal(pool, { workspaceId, principal } = {}) {
  if (
    typeof workspaceId !== 'string' ||
    !workspaceId.trim() ||
    workspaceId !== workspaceId.trim() ||
    workspaceId === localWorkspaceId ||
    typeof principal?.userId !== 'string' ||
    !principal.userId.trim()
  ) {
    throw new Error('Explicit non-local workspace and verified principal required');
  }
  const identity = Object.freeze({ userId: principal.userId });
  const authorize = (db, action) =>
    createWorkspaceAccess(
      postgresIdentity(db, { lockMembership: action === 'write' }).lookupMembership,
    )(identity, workspaceId, action);
  const { mode, snapshot, readRecord, changesSince, apply, upload, file } = recordSyncForWorkspace(
    pool,
    workspaceId,
    false,
    authorize,
  );
  return Object.freeze({ mode, snapshot, readRecord, changesSince, apply, upload, file });
}

function recordSyncForWorkspace(pool, workspaceId, rehearsal, authorize) {
  async function guard(db, lock = false) {
    if (authorize) await authorize(db, lock ? 'write' : 'read');
    const workspace = await workspaceFor(db, workspaceId, lock);
    if (!rehearsal && workspace?.mode !== 'records') {
      throw new RecordSyncError(409, 'workspace-in-legacy-mode');
    }
  }

  // One bound guard and pool; the scoped public surface is selected above.
  return {
    ...createAuthorityOperations({ pool, workspaceId }),
    ...createRecordReads({ pool, workspaceId, guard, authorize }),
    ...createRecordWrites({ pool, workspaceId, guard, rehearsal, authorize }),
    ...createAttachmentOperations({ pool, workspaceId, guard, authorize }),
  };
}
