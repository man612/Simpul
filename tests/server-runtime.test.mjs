import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readServerConfig } from '../server/config.mjs';
import { startRuntime } from '../server/runtime.mjs';

const DATABASE_URL = 'postgresql://synthetic:fake@db.example.invalid:5432/simpul?sslmode=verify-full';

test('server config defaults to loopback and preserves the supplied PostgreSQL URL', () => {
  assert.deepEqual(readServerConfig({ DATABASE_URL }), { databaseUrl: DATABASE_URL, host: '127.0.0.1', port: 4290 });
  assert.deepEqual(readServerConfig({ DATABASE_URL, SIMPUL_BIND_HOST: '0.0.0.0', SIMPUL_PORT: '8443' }),
    { databaseUrl: DATABASE_URL, host: '0.0.0.0', port: 8443 });
  assert.equal(readServerConfig({ DATABASE_URL, SIMPUL_BIND_HOST: '::1' }).host, '::1');
});

test('invalid database configuration is rejected without echoing credentials', () => {
  for (const value of [undefined, '', 'postgresql://', 'mysql://fake:secret@db.invalid/simpul', 'postgresql://fake:secret@db.invalid', ' postgres://fake:secret@db.invalid/db', 'postgres://fake:secret@db.invalid/db#fragment']) {
    assert.throws(() => readServerConfig({ DATABASE_URL: value }), error =>
      error.message === 'DATABASE_URL must be an explicit PostgreSQL connection URL.');
  }
});

test('invalid explicit bind and port values fail instead of falling back', () => {
  for (const host of ['', 'localhost', '192.168.1.10', '::', 'example.invalid']) {
    assert.throws(() => readServerConfig({ DATABASE_URL, SIMPUL_BIND_HOST: host }), /SIMPUL_BIND_HOST/);
  }
  for (const port of ['', '0', '65536', '4290.5', '4e3', ' 4290', '-1']) {
    assert.throws(() => readServerConfig({ DATABASE_URL, SIMPUL_PORT: port }), /SIMPUL_PORT/);
  }
});

function fixture({ installed = false, fail } = {}) {
  const calls = [], primary = new Error('synthetic startup or close failure');
  const step = name => { calls.push(name); if (fail === name) throw primary; };
  const pool = {
    async query() { step('schema'); return { rows: [{ installed }] }; },
    async end() { step('pool.end'); },
  };
  const workspace = {}, recordSync = {};
  const app = {
    async listen(options) { step('listen'); assert.deepEqual(options, { host: '127.0.0.1', port: 4290 }); },
    async close() { step('app.close'); },
  };
  const deps = {
    async workspaceFactory(actual) { assert.equal(actual, pool); step('workspace'); return workspace; },
    syncFactory(actual) { assert.equal(actual, pool); step('sync'); return recordSync; },
    async appFactory(actual, options) {
      assert.equal(actual, workspace);
      assert.equal(options.recordSync, installed ? recordSync : undefined);
      step('app');
      return app;
    },
  };
  return { calls, primary, pool, deps, app };
}

test('runtime selects the existing schema mode and closes HTTP before pool once', async () => {
  for (const installed of [false, true]) {
    const { calls, pool, deps, app } = fixture({ installed });
    const runtime = await startRuntime(pool, readServerConfig({ DATABASE_URL }), deps);
    assert.equal(runtime.app, app);
    const first = runtime.close();
    assert.equal(runtime.close(), first);
    await first;
    assert.deepEqual(calls, ['workspace', 'schema', ...(installed ? ['sync'] : []), 'app', 'listen', 'app.close', 'pool.end']);
  }
});

test('startup failure releases owned resources and preserves the original error', async () => {
  for (const fail of ['workspace', 'schema', 'sync', 'app', 'listen']) {
    const { calls, primary, pool, deps } = fixture({ installed: true, fail });
    await assert.rejects(startRuntime(pool, readServerConfig({ DATABASE_URL }), deps), error => error === primary);
    assert.equal(calls.at(-1), 'pool.end');
    assert.equal(calls.filter(call => call === 'app.close').length, fail === 'listen' ? 1 : 0);
  }
});

test('pool closes even if HTTP close fails and repeat shutdown preserves failure', async () => {
  const { calls, primary, pool, deps } = fixture({ fail: 'app.close' });
  const runtime = await startRuntime(pool, readServerConfig({ DATABASE_URL }), deps);
  await assert.rejects(runtime.close(), error => error === primary);
  await assert.rejects(runtime.close(), error => error === primary);
  assert.deepEqual(calls.slice(-2), ['app.close', 'pool.end']);
  assert.equal(calls.filter(call => call === 'pool.end').length, 1);
});
