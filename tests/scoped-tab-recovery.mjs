import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const identity = { deploymentId: 'restart-server', accountId: 'restart-account', workspaceId: 'restart-workspace' };

async function openPage(context, origin) {
  const page = await context.newPage();
  await page.route(origin + '/scope-tab.html', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>Scoped tab recovery</title>',
  }));
  await page.goto(origin + '/scope-tab.html');
  return page;
}

async function install(page, identity, paused = false) {
  await page.evaluate(async ({ identity, paused }) => {
    const { openScopedSession } = await import('/src/record-sync/scoped-session.js');
    const row = { id: 'r', kind: 'note', name: 'before' };
    const json = data => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
    window.calls = [];
    let release;
    const barrier = new Promise(resolve => { release = resolve; });
    window.releaseSnapshot = release;
    window.source = 'source-original';
    window.session = await openScopedSession(identity, 'synthetic-token', {
      fetcher: async path => {
        window.calls.push(path);
        if (path.includes('snapshot')) {
          if (paused) await barrier;
          return json({ cursor: 0, sourceHash: window.source, records: [{ id: 'r', position: 0, version: 1, record: row }] });
        }
        if (path.includes('changes')) return json({ head: 0, cursor: 0, sourceHash: window.source, batches: [] });
        throw new Error('Unexpected network write in recovery test');
      },
    });
    window.startSync = () => {
      window.job = window.session.sync().then(() => 'ok', error => error.message);
    };
  }, { identity, paused });
}

export async function testScopedTabRecovery(origin) {
  const profile = await mkdtemp(join(tmpdir(), 'simpul-scoped-recovery-'));
  let context;
  try {
    context = await chromium.launchPersistentContext(profile, { headless: true });
    const a = await openPage(context, origin);
    const b = await openPage(context, origin);
    const c = await openPage(context, origin);
    await install(a, identity, true);
    await install(b, identity);
    await install(c, { ...identity, accountId: 'other' });
    await a.evaluate(() => window.startSync());
    await a.waitForFunction(() => window.calls.some(path => path.includes('snapshot')));
    await b.evaluate(() => window.startSync());
    await b.waitForFunction(async () => {
      const { pending } = await navigator.locks.query();
      return pending.some(lock => lock.name.startsWith('simpul-sync-v1:'));
    });
    assert.deepEqual(await b.evaluate(() => window.calls), [], 'same-scope tab sent requests while waiting');
    await c.evaluate(() => window.startSync());
    assert.equal(await c.evaluate(() => window.job), 'ok', 'different scope blocked');
    // Cancel a waiting lock request without touching another tab's active work.
    await b.evaluate(() => window.session.close());
    assert.notEqual(await b.evaluate(() => window.job), 'ok');
    assert.deepEqual(await b.evaluate(() => window.calls), []);
    await a.evaluate(() => window.releaseSnapshot());
    assert.equal(await a.evaluate(() => window.job), 'ok');
    await install(b, identity);
    await b.evaluate(() => window.startSync());
    assert.equal(await b.evaluate(() => window.job), 'ok');
    assert.ok(!(await b.evaluate(() => window.calls)).some(path => path.includes('snapshot')), 'second tab reinitialized database');
    await a.evaluate(() => window.session.mutate(rows => rows.map(row => ({ ...row, name: 'unsent edit' }))));
    assert.equal(await b.evaluate(async () => (await window.session.view()).data[0].name), 'unsent edit');
    // Invalid structured-clone input must roll back the entire local transaction.
    const failed = await a.evaluate(async () => {
      try {
        await window.session.mutate(rows => rows.map(row => ({ ...row, name: 'bad edit', invalid: () => {} })));
        return false;
      } catch { return true; }
    });
    assert.equal(failed, true);
    assert.equal(await b.evaluate(async () => (await window.session.view()).data[0].name), 'unsent edit');
    // Drafts are independent of committed records/outbox and scoped by account.
    const first = await a.evaluate(() => window.session.writeDraft('editor-r', null, { name: 'draft v1' }));
    assert.equal((await b.evaluate(() => window.session.readDraft('editor-r'))).revision, first);
    assert.equal(await c.evaluate(() => window.session.readDraft('editor-r')), null);
    const next = await b.evaluate(revision => window.session.writeDraft('editor-r', revision, { name: 'draft v2' }), first);
    assert.notEqual(next, first);
    await assert.rejects(a.evaluate(revision => window.session.writeDraft('editor-r', revision, { name: 'stale' }), first), /Draft changed/);
    await assert.rejects(a.evaluate(revision => window.session.discardDraft('editor-r', revision), first), /Draft changed/);
    await assert.rejects(b.evaluate(revision => window.session.writeDraft('editor-r', revision, { bad: () => {} }), next));
    assert.deepEqual(await a.evaluate(() => window.session.readDraft('editor-r')), { revision: next, value: { name: 'draft v2' } });
    assert.equal((await a.evaluate(() => window.session.view())).data[0].name, 'unsent edit');
    // Wrong source generation must reject before changing records or pending data.
    await b.evaluate(() => { window.source = 'wrong-source'; window.startSync(); });
    assert.match(await b.evaluate(() => window.job), /Sumber sinkronisasi berubah/);
    assert.equal(await b.evaluate(async () => (await window.session.view()).dirty), true);
    // Real Chromium process shutdown/relaunch, same temporary profile and origin.
    // No claim that an abrupt power failure has identical durability.
    await context.close();
    context = await chromium.launchPersistentContext(profile, { headless: true });
    const reopened = await openPage(context, origin);
    await install(reopened, identity);
    const restored = await reopened.evaluate(() => window.session.view());
    assert.equal(restored.dirty, true);
    assert.equal(restored.data[0].name, 'unsent edit');
    const other = await openPage(context, origin);
    await install(other, { ...identity, accountId: 'other' });
    const otherView = await other.evaluate(() => window.session.view());
    assert.equal(otherView.dirty, false);
    assert.equal(otherView.data[0].name, 'before');
    assert.deepEqual(await reopened.evaluate(() => window.session.readDraft('editor-r')), { revision: next, value: { name: 'draft v2' } });
    assert.equal(await other.evaluate(() => window.session.readDraft('editor-r')), null);
    const deleted = await reopened.evaluate(revision => window.session.discardDraft('editor-r', revision), next);
    assert.notEqual(deleted, next);
    assert.deepEqual(await reopened.evaluate(() => window.session.readDraft('editor-r')), { revision: deleted, deleted: true });
    await assert.rejects(reopened.evaluate(() => window.session.writeDraft('editor-r', null, { name: 'stale absence' })), /Draft changed/);
    const recreated = await reopened.evaluate(revision => window.session.writeDraft('editor-r', revision, { name: 'recreated' }), deleted);
    assert.notEqual(recreated, next);
    await assert.rejects(reopened.evaluate(revision => window.session.discardDraft('editor-r', revision), next), /Draft changed/);
    await reopened.evaluate(() => window.session.close());
    await assert.rejects(reopened.evaluate(() => window.session.readDraft('editor-r')));
    console.log('SCOPED DRAFT RECOVERY PASS');
    console.log('SCOPED TAB RECOVERY PASS');
  } finally {
    try { await context?.close(); } finally { await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
  }
}
