import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readdir } from 'node:fs/promises';
import { fixture } from './fixtures.mjs';
import { memoryWorkspace, startTestApp } from './runtime.mjs';
import { testWorkspaceApi } from './api.mjs';
import { withPostgres } from './postgres.mjs';
import { postgresWorkspace } from '../server/postgres-workspace.mjs';
import { planWorkspace, restoreWorkspace } from '../scripts/migration/workspace-plan.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const [mode, ...args] = process.argv.slice(2);
const regression = ['refined-ui-test.cjs', 'industrial-motion-test.cjs', 'technical-test.cjs', 'palette-test.cjs'];

function legacy(script, server, scriptArgs = []) {
  console.log('Running', script, 'with', server.database);
  return new Promise((resolve, reject) => {
    const scriptPath = regression.includes(script)
      ? fileURLToPath(new URL('./browser-regressions/' + script, import.meta.url))
      : script;
    const child = spawn(process.execPath, [scriptPath, ...scriptArgs], {
      cwd: root,
      stdio: 'inherit',
      env: {
        ...process.env,
        SIMPUL_TEST_ORIGIN: server.origin,
        SIMPUL_TEST_TOKEN: server.token,
      },
      timeout: 240000,
      windowsHide: true,
    });
    child.on('error', reject);
    child.on('close', (code, signal) => code === 0
      ? resolve()
      : reject(new Error(script + ' failed (' + (signal || code) + ')')));
  });
}

async function withTestApp(workspace, data, run) {
  const server = await startTestApp(workspace, data);
  try {
    return await run(server);
  } finally {
    await server.app.close();
  }
}

async function main() {
  if (mode === 'db' && args.every(arg => /^--engine=(podman|docker)$/.test(arg) || arg === '--browser')) {
    const engine = args.find(arg => arg.startsWith('--engine='))?.slice('--engine='.length) ?? 'podman';
    await withPostgres(engine, async (pool, newPool) => {
      const data = fixture();
      const workspace = await postgresWorkspace(pool);
      const saved = await withTestApp(workspace, data, async (server) => {
        if (args.includes('--browser')) await legacy('refined-ui-test.cjs', server);
        else console.log('SKIPPED: browser save to PostgreSQL (enable --browser)');
        const afterBrowser = await workspace.read();
        assert.deepEqual(afterBrowser.data, data, 'Expected only the seeded data after browser cleanup');
        return testWorkspaceApi(server, data);
      });
      const reconnect = newPool();
      try {
        const reopened = await postgresWorkspace(reconnect);
        const persisted = JSON.parse(JSON.stringify(await reopened.read()));
        assert.deepEqual(persisted, saved);
        const { manifest } = planWorkspace(persisted);
        assert.deepEqual(restoreWorkspace(JSON.parse(JSON.stringify(manifest))), persisted);
        console.log('MIGRATION REHEARSAL PASS: recovered the serialized PostgreSQL workspace row');
        console.log('POSTGRES PASS: persisted data and revision through a new connection and repeated initialization');
      } finally {
        await reconnect.end();
      }
    });
    return;
  }
  if (mode === 'sync-db' && args.length <= 1 && args.every(arg => /^--engine=(podman|docker)$/.test(arg))) {
    const { testRecordSync } = await import('./record-sync-db.mjs');
    await withPostgres(args[0]?.split('=')[1] ?? 'podman', testRecordSync);
    return;
  }
  if (mode === 'sync-browser' && args.length <= 1 && args.every(arg => /^--engine=(podman|docker)$/.test(arg))) {
    const { testOfflineRecordSync } = await import('./record-sync-browser.mjs');
    await withPostgres(args[0]?.split('=')[1] ?? 'podman', testOfflineRecordSync);
    return;
  }
  if (mode === 'sync-cutover' && args.length <= 1 && args.every(arg => /^--engine=(podman|docker)$/.test(arg))) {
    const { testWorkspaceCutover } = await import('./record-sync-cutover.mjs');
    await withPostgres(args[0]?.split('=')[1] ?? 'podman', testWorkspaceCutover);
    return;
  }
  if (mode === 'ui' && args.length === 0) {
    await withTestApp(memoryWorkspace(), fixture(), server => testWorkspaceApi(server, fixture()));
    const failures = [];
    for (const script of regression) {
      try {
        await withTestApp(memoryWorkspace(), fixture(), server => legacy(script, server));
      } catch (error) {
        console.error(error.message);
        failures.push(script);
      }
    }
    assert.deepEqual(failures, [], 'Browser regression failures');
    return;
  }
  if (mode === 'legacy' && args.length) {
    const [script, ...scriptArgs] = args;
    const known = await readdir(root);
    assert.ok(/^[a-z-]+-(?:test|debug|debug-css)\.cjs$|^render-(?:context-)?assets\.cjs$/.test(script)
      && (regression.includes(script) || known.includes(script)), 'Choose an existing browser regression or root diagnostic script');
    const data = fixture(script === 'smoke-test.cjs' ? 'empty' : 'demo');
    await withTestApp(memoryWorkspace(), data, server => legacy(script, server, scriptArgs));
    return;
  }
  if (mode === 'perf') {
    const { profile } = await import('./profile.mjs');
    const engines = args.filter(arg => /^--engine=(docker|podman)$/.test(arg));
    assert.ok(engines.length <= 1, 'Choose only one container engine');
    const [engine] = engines;
    const options = args.filter(arg => arg !== engine);
    if (engine) {
      await withPostgres(engine.split('=')[1], async (pool, _newPool, metadata) => {
        const workspace = await postgresWorkspace(pool);
        await withTestApp(workspace, fixture('large'), server => profile(server, options, metadata));
      });
    } else {
      await withTestApp(memoryWorkspace(), fixture('large'), server => profile(server, options));
    }
    return;
  }
  throw new Error('Use npm run test:ui, test:db, test:sync-db, test:sync-browser, test:sync-cutover, test:legacy or test:perf');
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
