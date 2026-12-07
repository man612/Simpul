// Install explicitly in a staging environment after the existing workspace schema is present.
export async function installRecordSyncSchema(pool) {
  // PostgreSQL executes the statements in this single query as one implicit transaction.
  await pool.query(`
    ALTER TABLE workspace ADD COLUMN IF NOT EXISTS sync_authority text NOT NULL DEFAULT 'legacy'
      CHECK (sync_authority IN ('legacy', 'records'));
    ALTER TABLE workspace ADD COLUMN IF NOT EXISTS sync_rollback_cursor integer;
    ALTER TABLE workspace ADD COLUMN IF NOT EXISTS sync_rollback_source text;

    CREATE OR REPLACE FUNCTION enforce_workspace_authority() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      IF OLD.sync_authority = 'records' AND (TG_OP = 'DELETE' OR NEW.sync_authority = 'records') THEN
        RAISE EXCEPTION 'workspace-in-record-mode' USING ERRCODE = '55000';
      END IF;
      IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END $$;
    CREATE OR REPLACE TRIGGER workspace_record_authority_fence
      BEFORE UPDATE OR DELETE ON workspace
      FOR EACH ROW EXECUTE FUNCTION enforce_workspace_authority();

    CREATE TABLE IF NOT EXISTS workspace_record_state (
      workspace_id text PRIMARY KEY REFERENCES workspace(id),
      source_revision integer NOT NULL CHECK (source_revision >= 0),
      source_hash text NOT NULL CHECK (source_hash ~ '^[a-f0-9]{64}$'),
      cursor integer NOT NULL DEFAULT 0 CHECK (cursor >= 0),
      next_position integer NOT NULL CHECK (next_position >= 0),
      retired boolean NOT NULL DEFAULT false
    );

    ALTER TABLE workspace_record_state ADD COLUMN IF NOT EXISTS retired boolean NOT NULL DEFAULT false;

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

    ALTER TABLE workspace_record_blob ADD COLUMN IF NOT EXISTS thumbnail bytea;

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
