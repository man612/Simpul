import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createExpiringPrincipalResolver,
  createPrincipalResolver,
} from '../server/identity/resolve-principal.mjs';
import { createNativeGrant, maxNativeLeaseMs } from '../server/identity/native-grant.mjs';
import { createAuthenticatedAppForRehearsal } from '../server/identity/authenticated-app.mjs';

const headers = { authorization: 'Bearer qa-token', 'x-simpul-workspace': 'work' };
const principal = { userId: 'internal-42', expiresAt: 10000 };

test('verified principal preserves credential expiry without changing record principal shape', async () => {
  const deps = {
    issuer: 'issuer',
    verifyCredential: async () => ({ issuer: 'issuer', subject: 'external', expiresAt: 10000 }),
    lookupIdentity: async () => ({ userId: 'internal-42', active: true }),
    now: () => 1000,
  };
  assert.deepEqual(await createExpiringPrincipalResolver(deps)('token'), principal);
  assert.deepEqual(await createPrincipalResolver(deps)('token'), { userId: 'internal-42' });
});

test('grant is bounded by verified expiry and authoritative membership, not asserted identity', async () => {
  const calls = [];
  let expiry = 10000;
  const grant = createNativeGrant({
    deployment: 'server',
    resolveExpiringPrincipal: async () => ({ ...principal, expiresAt: expiry }),
    lookupMembership: async (...key) => {
      calls.push(key);
      return { role: 'editor', active: true };
    },
    now: () => 1000,
  });
  const result = await grant({ ...headers, 'x-simpul-account': 'attacker', 'x-role': 'owner' });
  assert.deepEqual(result, {
    deployment: 'server',
    user: 'internal-42',
    workspace: 'work',
    role: 'editor',
    active: true,
    ttlMs: 9000,
  });
  assert.deepEqual(calls, [['internal-42', 'work']]);
  expiry = 1000 + maxNativeLeaseMs * 2;
  assert.equal((await grant(headers)).ttlMs, maxNativeLeaseMs);
});

test('grant denies expired credentials, viewers, inactive members and unavailable lookup', async () => {
  let now = 1000;
  let membership = { role: 'viewer', active: true };
  const grant = createNativeGrant({
    deployment: 'server',
    resolveExpiringPrincipal: async () => principal,
    lookupMembership: async () => membership,
    now: () => now,
  });
  const denied = (promise, status) =>
    assert.rejects(promise, (error) => error.statusCode === status);
  await denied(grant(headers), 403);
  membership = { role: 'editor', active: false };
  await denied(grant(headers), 403);
  now = 10000;
  await denied(grant(headers), 401);
  now = 1000;
  const late = createNativeGrant({
    deployment: 'server',
    resolveExpiringPrincipal: async () => principal,
    lookupMembership: async () => {
      now = 10000;
      return { role: 'owner', active: true };
    },
    now: () => now,
  });
  await denied(late(headers), 401);
  await denied(grant({ ...headers, authorization: 'Basic token' }), 401);
  await denied(grant({ ...headers, 'x-simpul-workspace': 'local' }), 403);
});

test('actual Fastify native grant route uses bound membership lookup and safe no-store responses', async () => {
  let membership = { role: 'owner', active: true };
  const calls = [];
  const pool = {
    async connect() {
      assert.fail('Record repository must not open');
    },
    async query(sql, values) {
      calls.push(values);
      assert.match(sql, /m\.user_id = \$1 AND m\.workspace_id = \$2/);
      if (!membership) throw Error('private synthetic database error');
      return { rows: [membership] };
    },
  };
  const app = await createAuthenticatedAppForRehearsal(pool, {
    resolvePrincipal: async () => ({ userId: 'internal-42' }),
    nativeGrant: {
      deployment: 'server',
      resolveExpiringPrincipal: async () => ({ ...principal, expiresAt: Date.now() + 60000 }),
    },
  });
  try {
    const url = '/api/native/session-grant';
    const ok = await app.inject({ url, headers });
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.headers['cache-control'], 'no-store');
    assert.equal(ok.json().user, 'internal-42');
    assert.ok(ok.json().ttlMs > 0 && ok.json().ttlMs <= 60000);
    assert.deepEqual(calls, [['internal-42', 'work']]);
    const missing = await app.inject({ url });
    assert.equal(missing.statusCode, 401);
    assert.match(missing.headers['www-authenticate'], /^Bearer/);
    membership = { role: 'viewer', active: true };
    assert.equal((await app.inject({ url, headers })).statusCode, 403);
    membership = null;
    const unavailable = await app.inject({ url, headers });
    assert.equal(unavailable.statusCode, 503);
    assert.deepEqual(unavailable.json(), { error: 'access-unavailable' });
    assert.equal(unavailable.headers['cache-control'], 'no-store');
    const normal = await app.inject({ url: '/api/records/snapshot', headers });
    assert.equal(normal.statusCode, 400);
  } finally {
    await app.close();
  }
});
