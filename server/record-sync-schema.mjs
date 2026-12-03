// Install explicitly in a staging environment after the existing workspace schema is present.
export async function installRecordSyncSchema(pool) {
  // PostgreSQL executes the statements in this single query as one implicit transaction.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS workspace_record_state (
      workspace_id text PRIMARY KEY REFERENCES workspace(id),
      source_revision integer NOT NULL CHECK (source_revision >= 0),
      source_hash text NOT NULL CHECK (source_hash ~ '^[a-f0-9]{64}$'),
      cursor integer NOT NULL DEFAULT 0 CHECK (cursor >= 0),
      next_position integer NOT NULL CHECK (next_position >= 0)
    );

    CREATE TABLE IF NOT EXISTS workspace_record (
      workspace_id text NOT NULL REFERENCES workspace_record_state(workspace_id),
      record_id text NOT NULL,
      version integer NOT NULL CHECK (version > 0),
      position integer NOT NULL CHECK (position >= 0),
      payload jsonb,
      files jsonb NOT NULL CHECK (jsonb_typeof(files) = 'array'),
      PRIMARY KEY (workspace_id, record_id),
      UNIQUE (workspace_id, position),
      CHECK (
        (payload IS NULL AND files = '[]'::jsonb)
        OR (payload IS NOT NULL AND jsonb_typeof(payload) = 'object' AND payload ? 'id' AND payload->>'id' = record_id)
      )
    );

    CREATE TABLE IF NOT EXISTS workspace_record_blob (
      workspace_id text NOT NULL REFERENCES workspace_record_state(workspace_id),
      hash text NOT NULL CHECK (hash ~ '^[a-f0-9]{64}$'),
      bytes bytea NOT NULL,
      PRIMARY KEY (workspace_id, hash)
    );

    CREATE TABLE IF NOT EXISTS workspace_record_batch (
      workspace_id text NOT NULL REFERENCES workspace_record_state(workspace_id),
      cursor integer NOT NULL CHECK (cursor > 0),
      operation_id text NOT NULL,
      request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
      changes jsonb NOT NULL CHECK (jsonb_typeof(changes) = 'array'),
      request_bytes integer NOT NULL CHECK (request_bytes > 0),
      PRIMARY KEY (workspace_id, cursor),
      UNIQUE (workspace_id, operation_id)
    );
  `);
}
