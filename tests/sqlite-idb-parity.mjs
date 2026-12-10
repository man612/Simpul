import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openSqliteHarness } from './sqlite-harness.mjs';
import { createSqliteRecordCore } from '../src/native/sqlite-record-core.js';
import { runStorageCoreScenario } from './storage-core-scenario.mjs';

export async function testSqliteIdbParity(browser, origin) {
  const dir = await mkdtemp(join(tmpdir(), 'simpul-sqlite-parity-'));
  let context;
  try {
    const nativeTrace = await runStorageCoreScenario(() =>
      createSqliteRecordCore(
        openSqliteHarness(
          join(dir, 'parity.sqlite'),
          JSON.stringify(['server', 'account', 'workspace']),
        ),
      ),
    );
    context = await browser.newContext();
    const page = await context.newPage(),
      url = origin + '/storage-parity.html';
    await page.route(url, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Storage parity</title>',
      }),
    );
    await page.goto(url);
    const browserTrace = await page.evaluate(async () => {
      const { runStorageCoreScenario } = await import('/tests/storage-core-scenario.mjs');
      const { openRecordWorkspace } = await import('/src/record-sync/record-store.js');
      return runStorageCoreScenario(() => openRecordWorkspace('simpul-storage-parity'));
    });
    assert.equal(nativeTrace.length, 8);
    assert.deepEqual(nativeTrace, browserTrace);
    assert.equal(nativeTrace[4].view.conflicts.length, 1);
    assert.equal(nativeTrace[6].view.dirty, false);
    assert.equal(nativeTrace[7].state.retired, true);
    console.log('SQLITE / INDEXEDDB CORE PARITY PASS (8 states, real file and Chromium)');
  } finally {
    if (context) await context.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
