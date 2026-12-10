import { maxBatchSize, feedByteBudget } from './limits.mjs';
import { RecordSyncError } from './errors.mjs';
import { transaction } from './transaction.mjs';
import { stateFor, requireStaged, workspaceFor, allRecords, hydrate } from './queries.mjs';

export function createRecordReads({ pool, workspaceId, guard, authorize }) {
  async function mode() {
    const readMode = async (db) => {
      if (authorize) await authorize(db, 'read');
      const workspace = await workspaceFor(db, workspaceId);
      return {
        mode: workspace.mode,
        rollbackCursor: workspace.rollbackCursor,
        rollbackSource: workspace.rollbackSource,
      };
    };
    return authorize
      ? transaction(pool, readMode, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
      : readMode(pool);
  }

  async function snapshot(separateFiles = false) {
    return transaction(
      pool,
      async (db) => {
        await guard(db);
        const { cursor, sourceRevision, sourceHash } = requireStaged(
          await stateFor(db, workspaceId),
        );
        const rows = await allRecords(db, workspaceId);
        return {
          cursor,
          sourceRevision,
          sourceHash,
          records: separateFiles ? rows : await hydrate(db, workspaceId, rows),
        };
      },
      'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
    );
  }

  async function readRecord(id, separateFiles = false) {
    return transaction(
      pool,
      async (db) => {
        await guard(db);
        const {
          rows: [record],
        } = await db.query(
          `
        SELECT item.record_id AS id, item.version, item.position, item.payload AS record, item.files
        FROM workspace_record_state AS state
        LEFT JOIN workspace_record AS item ON item.workspace_id = state.workspace_id AND item.record_id = $2
        WHERE state.workspace_id = $1 AND NOT state.retired
      `,
          [workspaceId, id],
        );
        if (!record) throw new RecordSyncError(409, 'workspace-not-staged');
        if (record.id === null) throw new RecordSyncError(404, 'record-not-found');
        if (separateFiles) return record;
        const [entry] = await hydrate(db, workspaceId, [record]);
        return entry;
      },
      'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
    );
  }

  async function changesSince(after, limit, separateFiles = false) {
    if (
      !Number.isInteger(after) ||
      after < 0 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > maxBatchSize
    ) {
      throw new RecordSyncError(400, 'invalid-cursor-or-limit');
    }
    return transaction(
      pool,
      async (db) => {
        await guard(db);
        const { cursor: head, sourceHash } = requireStaged(await stateFor(db, workspaceId));
        if (after > head) throw new RecordSyncError(409, 'cursor-ahead-of-workspace', { head });
        // Each page contains complete transactions. Later commits remain beyond this read's head.
        const { rows } = await db.query(
          `
        WITH candidates AS (
          SELECT cursor, request_bytes FROM workspace_record_batch
          WHERE workspace_id = $1 AND cursor > $2 AND cursor <= $3
          ORDER BY cursor LIMIT $4
        ), page AS (
          SELECT cursor, sum(request_bytes) OVER (ORDER BY cursor) AS total,
                 row_number() OVER (ORDER BY cursor) AS seq
          FROM candidates
        )
        SELECT batch.cursor, batch.changes FROM page
        JOIN workspace_record_batch batch ON batch.workspace_id = $1 AND batch.cursor = page.cursor
        WHERE page.total <= $5 OR page.seq = 1
        ORDER BY batch.cursor
      `,
          [workspaceId, after, head, limit, feedByteBudget],
        );
        const entries = rows.flatMap((batch) => batch.changes);
        const records = separateFiles ? entries : await hydrate(db, workspaceId, entries);
        let start = 0;
        const batches = rows.map(({ cursor, changes }) => {
          const end = start + changes.length;
          const page = { cursor, changes: records.slice(start, end) };
          start = end;
          return page;
        });
        return { head, sourceHash, cursor: batches.at(-1)?.cursor ?? after, batches };
      },
      'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
    );
  }

  return { mode, snapshot, readRecord, changesSince };
}
