import assert from 'node:assert/strict';
import { installIdentitySchemaForRehearsal } from '../server/identity/schema.mjs';
import { postgresIdentity } from '../server/identity/postgres-identity.mjs';
import { createPrincipalResolver } from '../server/identity/resolve-principal.mjs';
import { createWorkspaceAccess } from '../server/identity/workspace-access.mjs';

const issuerA = 'https://issuer-a.example.invalid';
const issuerB = 'https://issuer-b.example.invalid';
const viewer = { userId: 'qa-viewer' };
const owner = { userId: 'qa-owner' };
const other = { userId: 'qa-other' };
const deny = (promise, code = 'access-denied') => assert.rejects(promise, error => error.code === code);
const rejectSql = (promise, code) => assert.rejects(promise, error => error.code === code);

// Only called inside the existing disposable test:sync-db runner.
export async function seedIdentityFixture(pool) {
  await installIdentitySchemaForRehearsal(pool);
  await installIdentitySchemaForRehearsal(pool);
  await pool.query("INSERT INTO workspace(id, revision, data) VALUES ('qa-other-workspace', 0, '[]')");
  await pool.query(`
    INSERT INTO simpul_user(id, active) VALUES
      ('qa-owner', true), ('qa-viewer', true), ('qa-other', true), ('qa-disabled', false), ('qa-default-denied', DEFAULT)
  `);
  const insertIdentity = (issuer, subject, user, active = true) => pool.query(
    'INSERT INTO simpul_external_identity(issuer, subject, user_id, active) VALUES ($1,$2,$3,$4)',
    [issuer, subject, user, active]);
  await insertIdentity(issuerA, 'CaseSensitive', owner.userId);
  await insertIdentity(issuerB, 'new-subject', owner.userId);
  await insertIdentity(issuerA, 'casesensitive', other.userId);
  await insertIdentity(issuerB, 'CaseSensitive', other.userId);
  await insertIdentity(issuerA, 'revoked', owner.userId, false);
  await insertIdentity(issuerA, 'disabled', 'qa-disabled');
  await insertIdentity(issuerA, 'default-denied', 'qa-default-denied');
  await rejectSql(insertIdentity(issuerA, 'CaseSensitive', other.userId), '23505');
  await rejectSql(insertIdentity(issuerA, 'missing-user', 'qa-nonexistent'), '23503');
  await rejectSql(insertIdentity(issuerA, '', owner.userId), '23514');
  await pool.query(`
    INSERT INTO simpul_workspace_membership(workspace_id, user_id, role, active) VALUES
      ('local', 'qa-owner', 'owner', true),
      ('local', 'qa-viewer', 'viewer', true),
      ('qa-other-workspace', 'qa-other', 'editor', true),
      ('local', 'qa-disabled', 'owner', true),
      ('local', 'qa-default-denied', 'editor', true),
      ('qa-other-workspace', 'qa-owner', 'editor', DEFAULT)
  `);
  const add = (workspace, user, role) => pool.query(
    'INSERT INTO simpul_workspace_membership(workspace_id,user_id,role,active) VALUES ($1,$2,$3,true)',
    [workspace,user,role]);
  await rejectSql(add('local', owner.userId, 'editor'), '23505');
  await rejectSql(add('missing-workspace', owner.userId, 'owner'), '23503');
  await rejectSql(add('local', 'missing-user', 'viewer'), '23503');
  await rejectSql(add('local', other.userId, 'admin'), '23514');

  const adapter = postgresIdentity(pool);
  const access = createWorkspaceAccess(adapter.lookupMembership);
  await access(viewer, 'local', 'read');
  await pool.query("UPDATE simpul_workspace_membership SET active=false WHERE workspace_id='local' AND user_id='qa-viewer'");
  await deny(access(viewer, 'local', 'read'));
  await pool.query("UPDATE simpul_workspace_membership SET active=true WHERE workspace_id='local' AND user_id='qa-viewer'");
  await assertIdentityFixture(pool);
  console.log('IDENTITY CONSTRAINT PASS: exact identity mapping, FK/uniqueness, deny-by-default membership and revocation');
}

export async function assertIdentityFixture(db) {
  const adapter = postgresIdentity(db);
  // Synthetic proof only, no actual provider token verification.
  const resolve = (issuer, subject) => createPrincipalResolver({
    issuer, verifyCredential: async () => ({ issuer, subject, expiresAt: 2000 }),
    lookupIdentity: adapter.lookupIdentity, now: () => 1000,
  })('synthetic-credential');
  assert.deepEqual(await resolve(issuerA, 'CaseSensitive'), owner);
  assert.deepEqual(await resolve(issuerB, 'new-subject'), owner);
  assert.deepEqual(await resolve(issuerA, 'casesensitive'), other);
  assert.deepEqual(await resolve(issuerB, 'CaseSensitive'), other);
  await deny(resolve(issuerA, 'unlinked'), 'identity-unlinked');
  await deny(resolve(issuerA, 'revoked'), 'identity-inactive');
  await deny(resolve(issuerA, 'disabled'), 'identity-inactive');
  await deny(resolve(issuerA, 'default-denied'), 'identity-inactive');
  const access = createWorkspaceAccess(adapter.lookupMembership);
  await access(owner, 'local', 'read');
  await access(owner, 'local', 'write');
  await access(viewer, 'local', 'read');
  await access(other, 'qa-other-workspace', 'write');
  await deny(access(owner, 'qa-other-workspace', 'read'));
  await deny(access(viewer, 'local', 'write'));
  await deny(access(other, 'local', 'read'));
  await deny(access(other, 'local', 'write'));
  await deny(access({ userId: 'qa-disabled' }, 'local', 'read'));
  await deny(access({ userId: 'qa-default-denied' }, 'local', 'write'));
  await deny(access(owner, 'missing-workspace', 'read'));
  await deny(access(owner, 'local', 'manage-members'));
}
