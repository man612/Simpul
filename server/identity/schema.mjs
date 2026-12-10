// Additive candidate schema. Explicit rehearsal installation only; never
// called by startup, legacy migration, or record-sync schema installation.
export async function installIdentitySchemaForRehearsal(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS simpul_user (
      id text COLLATE "C" PRIMARY KEY CHECK (octet_length(id) BETWEEN 1 AND 128 AND btrim(id) <> ''),
      active boolean NOT NULL DEFAULT false
    );
    CREATE TABLE IF NOT EXISTS simpul_external_identity (
      issuer text COLLATE "C" NOT NULL CHECK (octet_length(issuer) BETWEEN 1 AND 1024 AND btrim(issuer) <> ''),
      subject text COLLATE "C" NOT NULL CHECK (octet_length(subject) BETWEEN 1 AND 255 AND btrim(subject) <> ''),
      user_id text COLLATE "C" NOT NULL REFERENCES simpul_user(id),
      active boolean NOT NULL DEFAULT false,
      PRIMARY KEY (issuer, subject)
    );
    CREATE INDEX IF NOT EXISTS simpul_external_identity_user_idx ON simpul_external_identity(user_id);
    CREATE TABLE IF NOT EXISTS simpul_workspace_membership (
      workspace_id text NOT NULL REFERENCES workspace(id),
      user_id text COLLATE "C" NOT NULL REFERENCES simpul_user(id),
      role text NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
      active boolean NOT NULL DEFAULT false,
      PRIMARY KEY (workspace_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS simpul_workspace_membership_user_idx ON simpul_workspace_membership(user_id);
  `);
}
