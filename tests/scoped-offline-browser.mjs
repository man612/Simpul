import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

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
      await atPost;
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
      local.close();
      return calls.length;
    });
    assert.ok(result >= 7);
    console.log('SCOPED OFFLINE REHEARSAL PASS');
  } finally {
    try { await browser?.close(); } finally { await server.close(); }
  }
}
