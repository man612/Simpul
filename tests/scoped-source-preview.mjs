import assert from 'node:assert/strict';

export async function testScopedSourcePreview(page) {
  const result = await page.evaluate(async () => {
    const { openScopedSession, offlineScope } = await import('/src/record-sync/scoped-session.js');
    const { openRecordWorkspace } = await import('/src/record-sync/record-store.js');
    const { sha256 } = await import('/src/record-sync/file-transport.js');
    const identity = { deploymentId: 'preview-server', accountId: 'preview-a', workspaceId: 'preview-work' };
    const check = (value, message) => { if (!value) throw new Error(message); };
    async function reject(fn, message) {
      try { await fn(); } catch { return; }
      throw new Error(message);
    }
    const hash = await sha256(Uint8Array.of(1, 2, 3));
    const json = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
    let generation = 'original', mode = 'records', deny = false, thumbnailType = 'image/webp', oversized = false, missing = false;
    let delay = false, reached, release;
    let calls = [];
    const fetcher = async (path, options) => {
      const account = options.headers.get('X-Simpul-Account');
      const token = options.headers.get('Authorization');
      check(options.credentials === 'omit' && options.redirect === 'error' && options.cache === 'no-store', 'unsafe request');
      calls.push({ path, method: options.method ?? 'GET', account, token });
      if (deny) return new Response('{}', { status: 403 });
      if (path === '/api/workspace/mode') return json({ mode });
      if (path.includes('snapshot')) return json({ sourceHash: generation, cursor: 0, records: [{ id: 'r', version: 1, position: 0, record: { id: 'r', kind: 'note', name: 'base' } }] });
      if (path.includes('changes')) return json({ sourceHash: generation, head: 0, cursor: 0, batches: [] });
      if (path.endsWith('/thumbnail')) {
        if (delay) {
          const body = new ReadableStream({ start(controller) {
            release = () => { controller.enqueue(Uint8Array.of(7)); controller.close(); };
            reached();
          } });
          return new Response(body, { headers: { 'content-type': 'image/webp' } });
        }
        if (missing) return new Response(null, { status: 404 });
        return new Response(oversized ? new Uint8Array(1024 * 1024 + 1) : Uint8Array.of(account === 'preview-a' ? 1 : 2), { headers: { 'content-type': thumbnailType } });
      }
      throw new Error('Unexpected request ' + path);
    };
    const a = await openScopedSession(identity, 'token-a', { fetcher });
    const b = await openScopedSession({ ...identity, accountId: 'preview-b' }, 'token-b', { fetcher });
    check((await a.readMode()).mode === 'records', 'wrong mode');
    mode = 'legacy';
    check((await a.readMode()).mode === 'legacy', 'legacy mode not observed');
    check(!(await a.view()).ready, 'mode read initialized workspace');
    mode = 'invalid';
    await reject(() => a.readMode(), 'invalid mode accepted');
    mode = 'records';
    const one = await a.readThumbnail(hash), two = await b.readThumbnail(hash);
    const value = async url => new Uint8Array(await (await fetch(url)).arrayBuffer())[0];
    check(await value(one.url) === 1 && await value(two.url) === 2, 'same hash crossed accounts');
    check(one.url !== two.url, 'shared preview URL');
    one.release(); one.release();
    await reject(() => fetch(one.url), 'released URL still readable');
    check(await value(two.url) === 2, 'release affected other account');
    const count = calls.length;
    await reject(() => a.readThumbnail('../secret'), 'bad hash accepted');
    check(calls.length === count, 'bad hash requested');
    thumbnailType = 'image/svg+xml';
    await reject(() => a.readThumbnail(hash), 'wrong type accepted');
    thumbnailType = 'image/webp'; oversized = true;
    await reject(() => a.readThumbnail(hash), 'oversized thumbnail accepted');
    oversized = false; missing = true;
    check(await a.readThumbnail(hash) === null, 'missing thumbnail not null');
    missing = false;
    // Preserve an already durable outbox if a restored server presents another generation.
    await a.sync();
    await a.mutate(rows => rows.map(row => ({ ...row, name: 'pending' })));
    const scope = offlineScope(identity);
    const raw = await openRecordWorkspace(scope.databaseName, { scopeKey: scope.key });
    const outbox = await raw.prepare(0);
    check(Boolean(outbox), 'missing durable outbox');
    generation = 'restored';
    calls = [];
    await reject(() => a.sync(), 'foreign source accepted');
    check(calls.length === 1 && calls[0].path.includes('changes'), 'write attempted before generation guard');
    check((await raw.state()).outbox.operationId === outbox.operationId, 'outbox lost');
    check((await a.view()).data[0].name === 'pending', 'pending edit lost');
    raw.close();
    // Close during body consumption, even when the synthetic transport ignores abort.
    delay = true;
    const entered = new Promise(resolve => { reached = resolve; });
    const late = a.readThumbnail(hash);
    const rejected = reject(() => late, 'late thumbnail published');
    await Promise.race([entered, late.then(() => { throw new Error('body barrier missing'); })]);
    await a.close(); release(); await rejected;
    check(await value(two.url) === 2, 'closing old scope revoked new scope');
    delay = false; deny = true;
    await reject(() => b.readMode(), 'denied mode accepted');
    await reject(() => fetch(two.url), 'denial did not revoke preview');
    await reject(() => b.readThumbnail(hash), 'denied session reused');
    await b.close();
    return true;
  });
  assert.equal(result, true);
  console.log('SCOPED SOURCE/PREVIEW PASS');
}
