import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canRetryShellBootstrap } from './offline-shell-retry.mjs';

const state = {
  secureContext: true,
  controlled: false,
  installing: null,
  waiting: null,
  active: null,
  cacheCount: 0,
};
const failure = {
  kind: 'browser-failed',
  path: '/registerSW.js',
  error: 'net::ERR_NETWORK_CHANGED',
  worker: false,
};
const audit = { expected: 99, failed: [], unavailable: false };
const evidence = { audit, events: [failure] };

test('initial transport interruption permits exactly one shell bootstrap recovery', () => {
  assert.equal(canRetryShellBootstrap(0, state, evidence), true);
  assert.equal(canRetryShellBootstrap(1, state, evidence), false);
});

test('worker state, cache or broken asset audit prevents recovery retry', () => {
  for (const changed of [
    { active: 'activated' },
    { installing: 'installing' },
    { waiting: 'installed' },
    { controlled: true },
    { secureContext: false },
    { cacheCount: 1 },
  ]) {
    assert.equal(canRetryShellBootstrap(0, { ...state, ...changed }, evidence), false);
  }
  const broken = { ...audit, failed: ['/asset.js'] };
  assert.equal(canRetryShellBootstrap(0, state, { ...evidence, audit: broken }), false);
  assert.equal(canRetryShellBootstrap(0, state, {}), false);
});

test('ordinary timeouts and other network or installation errors are never retried', () => {
  const missing = { ...failure, path: '/assets/app.js' };
  const offline = { ...failure, error: 'net::ERR_INTERNET_DISCONNECTED' };
  const worker = { kind: 'worker-error' };
  for (const events of [[], [missing], [offline], [failure, offline], [failure, worker]]) {
    assert.equal(canRetryShellBootstrap(0, state, { audit, events }), false);
  }
});
