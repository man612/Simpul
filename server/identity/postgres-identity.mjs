// Read-only adapter. Linking, provisioning and membership changes require a
// separately reviewed, authorized transaction; this module cannot perform them.
// Accept a pool or an already checked-out transaction client.
export function postgresIdentity(db, { lockMembership = false } = {}) {
  async function lookupIdentity(issuer, subject) {
    const { rows: [mapping] } = await db.query(`
      SELECT i.user_id AS "userId", (i.active AND u.active) AS active
      FROM simpul_external_identity AS i
      JOIN simpul_user AS u ON u.id = i.user_id
      WHERE i.issuer = $1 AND i.subject = $2
    `, [issuer, subject]);
    return mapping ?? null;
  }

  async function lookupMembership(userId, workspaceId) {
    const { rows: [membership] } = await db.query(`
      SELECT m.role, (m.active AND u.active) AS active
      FROM simpul_workspace_membership AS m
      JOIN simpul_user AS u ON u.id = m.user_id
      WHERE m.user_id = $1 AND m.workspace_id = $2
      ${lockMembership ? 'FOR SHARE OF m, u' : ''}
    `, [userId, workspaceId]);
    return membership ?? null;
  }

  return { lookupIdentity, lookupMembership };
}
