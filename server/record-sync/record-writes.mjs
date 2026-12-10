import { RecordSyncError } from './errors.mjs';
import { transaction } from './transaction.mjs';
import { stateFor, requireStaged, verifyFiles, storeBlobs, storeRecords } from './queries.mjs';
import { operationInput, acknowledgement } from './operation.mjs';
import { planWrite } from './plan-write.mjs';

export function createRecordWrites({ pool, workspaceId, guard, rehearsal, authorize }) {
  async function apply(operation) {
    const { ids, requestHash, requestBytes, blobs, prepared } = operationInput(operation);
    const { operationId, sourceHash } = operation;
    return transaction(
      pool,
      async (db) => {
        await guard(db, true);
        // Allocating cursors under the workspace row lock makes commit order and feed order match.
        const state = requireStaged(await stateFor(db, workspaceId, true));
        if ((!rehearsal || sourceHash !== undefined) && sourceHash !== state.sourceHash) {
          throw new RecordSyncError(409, 'workspace-source-changed');
        }
        const {
          rows: [replay],
        } = await db.query(
          `
        SELECT cursor, request_hash AS "requestHash", changes FROM workspace_record_batch
        WHERE workspace_id = $1 AND operation_id = $2
      `,
          [workspaceId, operationId],
        );
        if (replay) {
          if (replay.requestHash !== requestHash)
            throw new RecordSyncError(409, 'operation-id-reused');
          return acknowledgement(replay.cursor, replay.changes);
        }

        const { rows } = await db.query(
          `
        SELECT record_id AS id, version, position, payload IS NULL AS deleted
        FROM workspace_record WHERE workspace_id = $1 AND record_id = ANY($2::text[])
      `,
          [workspaceId, ids],
        );
        const { entries, nextPosition } = planWrite(rows, prepared, state);
        const cursor = state.cursor + 1;
        await verifyFiles(db, workspaceId, blobs, entries);
        await storeBlobs(db, workspaceId, blobs);
        await storeRecords(db, workspaceId, entries);
        await db.query(
          `
        INSERT INTO workspace_record_batch (workspace_id, cursor, operation_id, request_hash, request_bytes, changes)
        VALUES ($1, $2, $3, $4, $5, $6::jsonb)
      `,
          [workspaceId, cursor, operationId, requestHash, requestBytes, JSON.stringify(entries)],
        );
        await db.query(
          `
        UPDATE workspace_record_state SET cursor = $2, next_position = $3 WHERE workspace_id = $1
      `,
          [workspaceId, cursor, nextPosition],
        );
        return acknowledgement(cursor, entries);
      },
      authorize ? 'BEGIN ISOLATION LEVEL READ COMMITTED' : 'BEGIN',
    );
  }

  return { apply };
}
