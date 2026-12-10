import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorkspaceAccess, WorkspaceAccessError } from '../server/identity/workspace-access.mjs';
import { postgresIdentity } from '../server/identity/postgres-identity.mjs';

const denied = (promise, code = 'access-denied') => assert.rejects(promise, error =>
  error instanceof WorkspaceAccessError && error.code === code && error.message === code);

test('workspace access grants only the explicit read/write role matrix', async () => {
  for (const role of ['owner', 'editor', 'viewer', 'admin', 'unknown']) {
    for (const active of [true, false]) {
      const requireAccess = createWorkspaceAccess(async () => ({ role, active }));
      for (const action of ['read', 'write', 'manage', 'delete-workspace', undefined]) {
        const allowed = active && ((['owner', 'editor'].includes(role) && ['read', 'write'].includes(action)) ||
          (role === 'viewer' && action === 'read'));
        const result = requireAccess({ userId: 'u' }, 'w', action);
        if (allowed) assert.equal(await result, undefined);
        else await denied(result);
      }
    }
  }
});

test('missing or malformed principal, scope and action fail before lookup', async () => {
  let calls = 0;
  const access = createWorkspaceAccess(async () => { calls++; return { role: 'owner', active: true }; });
  for (const principal of [null, undefined, {}, { userId: '' }, { userId: ' ' }, { userId: 1 }]) {
    await denied(access(principal, 'w', 'read'));
  }
  for (const workspace of [null, undefined, '', ' ', 42]) await denied(access({ userId: 'u' }, workspace, 'read'));
  await denied(access({ userId: 'u' }, 'w', 'admin'));
  assert.equal(calls, 0);
  assert.throws(() => createWorkspaceAccess(null), /Invalid workspace access configuration/);
});

test('membership is scoped by exact internal user and workspace; asserted roles do not escalate', async () => {
  const calls = [];
  const access = createWorkspaceAccess(async (user, workspace) => {
    calls.push([user, workspace]);
    return user === 'u' && workspace === 'alpha' ? { role: 'viewer', active: true } : null;
  });
  const principal = { userId: 'u', role: 'owner' };
  await access(principal, 'alpha', 'read');
  await denied(access(principal, 'alpha', 'write'));
  await denied(access(principal, 'beta', 'read'));
  await denied(access({ userId: 'U' }, 'alpha', 'read'));
  assert.deepEqual(calls, [['u','alpha'], ['u','alpha'], ['u','beta'], ['U','alpha']]);
});

test('membership revocation and lookup failures deny rather than reuse prior access', async () => {
  let membership = { role: 'editor', active: true };
  const access = createWorkspaceAccess(async () => membership);
  await access({ userId: 'u' }, 'w', 'write');
  membership = { ...membership, active: false };
  await denied(access({ userId: 'u' }, 'w', 'write'));
  membership = null;
  await denied(access({ userId: 'u' }, 'w', 'read'));
  await denied(createWorkspaceAccess(async () => { throw new Error('synthetic private DB error'); })({ userId: 'u' }, 'w', 'read'), 'access-unavailable');
});

test('PostgreSQL adapter uses bound identity and membership parameters and returns no invented mapping', async () => {
  const calls = [];
  const adapter = postgresIdentity({ async query(sql, values) {
    calls.push({ sql, values });
    return { rows: [] };
  } });
  assert.equal(await adapter.lookupIdentity('issuer', "x' OR '1'='1"), null);
  assert.equal(await adapter.lookupMembership('u', 'w'), null);
  assert.deepEqual(calls.map(call => call.values), [['issuer', "x' OR '1'='1"], ['u', 'w']]);
  assert.match(calls[0].sql, /i\.issuer = \$1 AND i\.subject = \$2/);
  assert.match(calls[1].sql, /m\.user_id = \$1 AND m\.workspace_id = \$2/);
  assert.ok(!calls[0].sql.includes("x' OR"));
  assert.ok(calls.every(call => call.sql.includes('AND u.active')));
});
