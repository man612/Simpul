import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { testScopedTabRecovery } from './scoped-tab-recovery.mjs';
import { testScopedSourcePreview } from './scoped-source-preview.mjs';
import { testScopedStorageFailures } from './scoped-storage-failures.mjs';
import { testScopedFeedAtomicity } from './scoped-feed-atomicity.mjs';
import { testScopedAttachmentRecovery } from './scoped-attachment-recovery.mjs';
import { testLegacyWriteFence } from './legacy-write-fence.mjs';
import { testSqliteIdbParity } from './sqlite-idb-parity.mjs';

export async function testScopedOfflineBrowser() {
  const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0, strictPort: true } });
  let browser;
  try {
    await server.listen();
    const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.route(origin + '/scope-rehearsal.html', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Offline scope rehearsal</title>' }));
    await page.goto(origin + '/scope-rehearsal.html');
    const result = await page.evaluate(async () => {
      const { offlineScope, openScopedSession } = await import('/src/record-sync/scoped-session.js');
      const { openRecordWorkspace } = await import('/src/record-sync/record-store.js');
      const check = (condition, label) => { if (!condition) throw new Error(label); };
      const reject = async (fn, label) => {
        try { await fn(); } catch { return; }
        throw new Error(label);
      };
      const identity = { deploymentId: 'server-a', accountId: 'account-a', workspaceId: 'workspace-a' };
      const other = { ...identity, accountId: 'account-b' };
      const row = notes => ({ id: 'same-id', kind: 'note', name: 'Note', notes });
      const response = value => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
      const calls = [];
      let release;
      let reached;
      const barrier = new Promise(resolve => { release = resolve; });
      const atPost = new Promise(resolve => { reached = resolve; });
      const sourceHash = 'same-source';
      let savedOperation;
      let committed = false;
      let appliedRecord;
      const fetcher = async (path, options) => {
        const account = options.headers.get('X-Simpul-Account');
        const workspace = options.headers.get('X-Simpul-Workspace');
        const auth = options.headers.get('Authorization');
        calls.push({ path, account, workspace, auth });
        check(options.credentials === 'omit' && options.redirect === 'error', 'ambient credential or redirect');
        if (path.includes('snapshot')) return response({ cursor: 0, sourceHash, records: [{ id: 'same-id', version: 1, position: 0, record: row(account + workspace) }] });
        if (path.includes('changes')) {
          const after = Number(new URL(path, location.origin).searchParams.get('after'));
          const head = committed && account === 'account-a' && workspace === 'workspace-a' ? 1 : 0;
          return response({ sourceHash, head, cursor: head, batches: head > after ? [{ cursor: 1, changes: [{ id: 'same-id', version: 2, position: 0, record: appliedRecord }] }] : [] });
        }
        if (path.endsWith('operations')) {
          const body = JSON.parse(options.body);
          if (!savedOperation) {
            savedOperation = body.operationId;
            appliedRecord = body.changes[0].record;
            committed = true;
            reached();
            await barrier; // intentionally ignores abort: model a committed lost response
          } else check(savedOperation === body.operationId, 'operation replay changed ID');
          return response({ cursor: 1 });
        }
        throw new Error('unexpected request ' + path);
      };
      const local = await openRecordWorkspace();
      await local.initialize({ cursor: 0, sourceHash: 'legacy-local', records: [{ id: 'same-id', version: 1, position: 0, record: row('local only') }] });
      const a = await openScopedSession(identity, 'token-a', { fetcher });
      await a.sync();
      await a.mutate(rows => rows.map(r => ({ ...r, notes: 'pending A' })));
      const pending = a.sync();
      const rejected = reject(() => pending, 'closed sync resolved');
      await Promise.race([atPost, pending.then(() => { throw new Error('POST barrier not reached'); })]);
      await a.close();
      const b = await openScopedSession(other, 'token-b', { fetcher });
      await b.sync();
      check((await b.view()).data[0].notes === 'account-bworkspace-a', 'account data crossed');
      release();
      await rejected;
      await reject(() => a.view(), 'closed handle readable');
      const resumed = await openScopedSession(identity, 'token-a-new', { fetcher });
      check((await resumed.view()).dirty, 'outbox lost during close');
      await resumed.sync();
      check((await resumed.view()).data[0].notes === 'pending A' && !(await resumed.view()).dirty, 'replay failed');
      check(calls.filter(c => c.path.endsWith('operations')).map(c => c.auth).join(',') === 'Bearer token-a,Bearer token-a-new', 'old request changed credentials');
      const scopes = [identity, other, { ...identity, workspaceId: 'workspace-b' }, { ...identity, deploymentId: 'server-b' }];
      check(new Set(scopes.map(s => offlineScope(s).databaseName)).size === 4, 'scope collision');
      for (const separate of scopes.slice(2)) {
        const session = await openScopedSession(separate, 'token-test', { fetcher });
        check(!(await session.view()).ready, 'partition inherited records');
        await session.close();
      }
      check((await local.view()).data[0].notes === 'local only', 'legacy changed');
      await reject(() => openScopedSession({ ...identity, workspaceId: 'local' }, 'token-a'), 'local fallback');
      const denied = await openScopedSession({ ...identity, workspaceId: 'denied' }, 'token-x', { fetcher: async () => new Response('{}', { status: 403 }) });
      await reject(() => denied.sync(), 'denied sync succeeded');
      await reject(() => denied.view(), 'denied session still active');
      await denied.close();
      await resumed.close();
      await b.close();
      const { sha256 } = await import('/src/record-sync/file-transport.js');
      const bytes = Uint8Array.of(0, 1, 2);
      const hash = await sha256(bytes);
      for (const stopAt of ['HEAD', 'PUT']) {
        const fileIdentity = { ...identity, workspaceId: 'file-' + stopAt };
        const fileScope = offlineScope(fileIdentity);
        let unlock, entered;
        const wait = new Promise(resolve => { unlock = resolve; });
        const enteredFile = new Promise(resolve => { entered = resolve; });
        const methods = [];
        const fileFetcher = async (path, options) => {
          check(options.headers.get('Authorization') === 'Bearer file-old', 'file credential changed');
          if (path.includes('snapshot')) return response({ cursor: 0, sourceHash, records: [{ id: 'same-id', version: 1, position: 0, record: row('file base') }] });
          if (path.includes('changes')) return response({ sourceHash, head: 0, cursor: 0, batches: [] });
          const method = options.method;
          methods.push(method);
          check(path.endsWith('/files/' + hash), 'unexpected file request');
          if (method === stopAt) { entered(); await wait; }
          return new Response(null, { status: method === 'HEAD' ? 404 : 200 });
        };
        const old = await openScopedSession(fileIdentity, 'file-old', { fetcher: fileFetcher });
        await old.sync();
        await old.mutate(rows => rows.map(r => ({ ...r, attachments: [{ url: 'data:image/png;base64,AAEC' }] })));
        const job = old.sync();
        const failed = reject(() => job, 'closed file sync resolved');
        await Promise.race([enteredFile, job.then(() => { throw new Error('file barrier not reached'); })]);
        await old.close();
        const nextIdentity = { ...fileIdentity, accountId: 'account-b' };
        const nextScope = offlineScope(nextIdentity);
        const next = await openScopedSession(nextIdentity, 'file-new', { fetcher: async () => { throw new Error('unexpected new network request'); } });
        check(!(await next.view()).ready, 'file account inherited data');
        unlock();
        await failed;
        check(methods.join(',') === (stopAt === 'HEAD' ? 'HEAD' : 'HEAD,PUT'), 'late request continued');
        const oldRaw = await openRecordWorkspace(fileScope.databaseName, { scopeKey: fileScope.key });
        const nextRaw = await openRecordWorkspace(nextScope.databaseName, { scopeKey: nextScope.key });
        check((await oldRaw.state()).outbox && !(await oldRaw.cachedFile(hash)), 'outbox lost or stale file cache write');
        await oldRaw.cacheFile(hash, bytes);
        check(!(await nextRaw.cachedFile(hash)), 'file hash leaked across accounts');
        oldRaw.close();
        nextRaw.close();
        await next.close();
      }
      // A preexisting DB without matching scope metadata must never be claimed.
      const orphanIdentity = { ...identity, workspaceId: 'orphan' };
      const orphanScope = offlineScope(orphanIdentity);
      const orphan = await openRecordWorkspace(orphanScope.databaseName);
      orphan.close();
      await reject(() => openScopedSession(orphanIdentity, 'token-x', { fetcher }), 'missing metadata accepted');
      local.close();
      return calls.length;
    });
    assert.ok(result >= 7);
    console.log('SCOPED OFFLINE REHEARSAL PASS');
    await testScopedSourcePreview(page);
    await testScopedTabRecovery(origin);
    await testScopedStorageFailures(browser, origin);
    await testScopedFeedAtomicity(browser, origin);
    await testScopedAttachmentRecovery(browser, origin);
    await testLegacyWriteFence(browser, origin);
    await testSqliteIdbParity(browser, origin);
  } finally {
    try { await browser?.close(); } finally { await server.close(); }
  }
}
