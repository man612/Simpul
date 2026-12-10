import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPrincipalResolver, IdentityResolutionError } from '../server/identity/resolve-principal.mjs';

const issuerA = 'https://auth-a.example.invalid/project';
const issuerB = 'https://auth-b.example.invalid/realm';
const proof = (issuer = issuerA, subject = 'Case-Sensitive', extra = {}) =>
  ({ issuer, subject, expiresAt: 2000, ...extra });
const rejectsCode = (promise, code) => assert.rejects(promise, error =>
  error instanceof IdentityResolutionError && error.code === code && error.message === code);
const resolver = (overrides = {}) => createPrincipalResolver({
  issuer: issuerA, verifyCredential: async () => proof(),
  lookupIdentity: async () => ({ userId: 'internal-42', active: true }),
  now: () => 1000, ...overrides,
});

test('two independently verified external accounts can resolve to the same pre-linked internal user', async () => {
  const links = new Map([
    [JSON.stringify([issuerA, 'Case-Sensitive']), { userId: 'internal-42', active: true }],
    [JSON.stringify([issuerB, 'new-provider-id']), { userId: 'internal-42', active: true }],
    [JSON.stringify([issuerB, 'Case-Sensitive']), { userId: 'different-user', active: true }],
  ]);
  const lookupIdentity = async (iss, sub) => links.get(JSON.stringify([iss, sub])) || null;
  const first = resolver({ lookupIdentity });
  const second = resolver({ issuer: issuerB, lookupIdentity, verifyCredential: async () => proof(issuerB, 'new-provider-id') });
  assert.deepEqual(await first('synthetic-a'), await second('synthetic-b'));
  assert.deepEqual(await resolver({ issuer: issuerB, lookupIdentity, verifyCredential: async () => proof(issuerB) })('b'), { userId: 'different-user' });
});

test('invalid, expired or foreign proof never reaches identity lookup', async () => {
  let reads = 0;
  const lookupIdentity = async () => { reads++; return null; };
  for (const invalid of [null, proof(issuerB), proof(issuerA, ''), proof(issuerA, ' ', {}), proof(issuerA, 'x', { expiresAt: 1000 }), proof(issuerA, 'x', { expiresAt: NaN })]) {
    await rejectsCode(resolver({ lookupIdentity, verifyCredential: async () => invalid })('bad'), 'invalid-credential');
  }
  await rejectsCode(resolver({ lookupIdentity })(undefined), 'invalid-credential');
  assert.equal(reads, 0);
});

test('identity lookup preserves exact case and ignores email, userId and role asserted by the proof', async () => {
  const received = [];
  const resolve = resolver({
    verifyCredential: async () => proof(issuerA, 'Mixed-Case', { email: 'same@example.invalid', userId: 'spoofed', role: 'admin' }),
    lookupIdentity: async (...key) => {
      received.push(key);
      return { userId: 'internal-42', active: true, role: 'owner' };
    },
  });
  assert.deepEqual(await resolve('valid'), { userId: 'internal-42' });
  assert.deepEqual(received, [[issuerA, 'Mixed-Case']]);
  await rejectsCode(resolver({ lookupIdentity: async () => null })('unlinked'), 'identity-unlinked');
});

test('disabled users and unavailable adapters fail closed without forwarding raw error details', async () => {
  await rejectsCode(resolver({ lookupIdentity: async () => ({ userId: 'internal-42', active: false }) })('disabled'), 'identity-inactive');
  await rejectsCode(resolver({ lookupIdentity: async () => ({ userId: '', active: true }) })('invalid-mapping'), 'identity-unavailable');
  const failure = async () => { throw new Error('synthetic secret must not escape'); };
  await rejectsCode(resolver({ verifyCredential: failure })('provider-down'), 'identity-unavailable');
  await rejectsCode(resolver({ lookupIdentity: failure })('store-down'), 'identity-unavailable');
});

test('expiry during lookup and invalid resolver configuration cannot produce a principal', async () => {
  let clock = 1000;
  const resolve = resolver({ now: () => clock, lookupIdentity: async () => {
    clock = 2000;
    return { userId: 'internal-42', active: true };
  } });
  await rejectsCode(resolve('expired-during-lookup'), 'invalid-credential');
  assert.throws(() => resolver({ issuer: '' }), /Invalid identity adapter configuration/);
  assert.throws(() => resolver({ verifyCredential: null }), /Invalid identity adapter configuration/);
});
