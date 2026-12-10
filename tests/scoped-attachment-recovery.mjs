import assert from 'node:assert/strict';

export async function testScopedAttachmentRecovery(browser, origin) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const url = origin + '/scope-attachment-recovery.html';
    await page.route(url, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Attachment recovery</title>',
      }),
    );
    await page.goto(url);
    const result = await page.evaluate(async () => {
      const { openScopedSession, offlineScope } =
        await import('/src/record-sync/scoped-session.js');
      const { openRecordWorkspace } = await import('/src/record-sync/record-store.js');
      const { sha256 } = await import('/src/record-sync/file-transport.js');
      const identity = {
        deploymentId: 'attachment-server',
        accountId: 'attachment-account',
        workspaceId: 'attachment-work',
      };
      const scope = offlineScope(identity);
      const bytes = Uint8Array.of(1, 2, 3),
        hash = await sha256(bytes);
      const row = { id: 'r', kind: 'note', name: 'original' };
      const raw = await openRecordWorkspace(scope.databaseName, { scopeKey: scope.key });
      const json = (value) => new Response(JSON.stringify(value));
      await raw.initialize({
        cursor: 0,
        sourceHash: 'attachment-source',
        records: [{ id: 'r', version: 1, position: 0, record: row }],
      });
      await raw.mutate((rows) => rows.map((r) => ({ ...r, notes: 'unsent' })));
      await raw.writeDraft('editor', null, { note: 'draft' });
      const snapshot = async () => ({
        state: await raw.state(),
        view: await raw.view(),
        draft: await raw.readDraft('editor'),
      });
      const before = await snapshot();
      const entry = {
        id: 'r',
        version: 2,
        position: 0,
        record: { ...row, attachments: [{ name: 'remote' }] },
        files: [{ field: 'url', index: 0, hash, prefix: 'data:image/png;base64,' }],
      };
      let mode = 'corrupt',
        reads = 0,
        canceled = false,
        reached;
      const barrier = new Promise((resolve) => {
        reached = resolve;
      });
      const fetcher = async (path, options) => {
        if (path.includes('changes')) {
          const after = Number(new URL(path, location.origin).searchParams.get('after'));
          return json({
            sourceHash: 'attachment-source',
            head: 1,
            cursor: 1,
            batches: after === 0 ? [{ cursor: 1, changes: [entry] }] : [],
          });
        }
        if (path.endsWith('/files/' + hash)) {
          if (options.method === 'HEAD') return new Response(null, { status: 200 });
          reads++;
          if (mode === 'stalled')
            return new Response(
              new ReadableStream(
                {
                  pull() {
                    reached();
                  },
                  cancel() {
                    canceled = true;
                  },
                },
                { highWaterMark: 0 },
              ),
            );
          if (mode === 'corrupt') return new Response(Uint8Array.of(9));
          return new Response(bytes);
        }
        throw new Error('Unexpected request ' + path + ' ' + options.method);
      };
      const session = await openScopedSession(identity, 'synthetic-token', { fetcher });
      let invalid;
      try {
        await session.sync();
      } catch (error) {
        invalid = error.message;
      }
      const afterInvalid = await snapshot();
      const invalidCache = await raw.cachedFile(hash);
      mode = 'stalled';
      const job = session.sync().then(
        () => 'unexpected-success',
        (error) => error.name,
      );
      await Promise.race([
        barrier,
        job.then(() => {
          throw new Error('stalled stream not reached');
        }),
      ]);
      await session.close();
      const closed = await job;
      const afterClose = await snapshot();
      const closedCache = await raw.cachedFile(hash);
      // Retry valid bytes through a new authenticated handle; intentionally stop before sending local changes.
      mode = 'valid';
      const next = await openScopedSession(identity, 'synthetic-token-new', { fetcher });
      let retryStopped;
      try {
        await next.sync();
      } catch (error) {
        retryStopped = error.message;
      }
      const afterRetry = await snapshot();
      const cached = Array.from(await raw.cachedFile(hash));
      await next.close();
      raw.close();
      return {
        before,
        afterInvalid,
        afterClose,
        invalid,
        invalidCache,
        closedCache,
        closed,
        canceled,
        afterRetry,
        cached,
        reads,
        retryStopped,
      };
    });
    assert.match(result.invalid, /Checksum/);
    assert.equal(result.invalidCache, undefined);
    assert.equal(result.closedCache, undefined);
    assert.equal(result.closed, 'AbortError');
    assert.equal(result.canceled, true);
    assert.deepEqual(result.afterInvalid, result.before);
    assert.deepEqual(result.afterClose, result.before);
    assert.match(result.retryStopped, /Unexpected request/);
    assert.equal(result.afterRetry.state.cursor, 1);
    assert.equal(result.afterRetry.view.dirty, true);
    assert.equal(result.afterRetry.view.data[0].notes, 'unsent');
    assert.equal(result.afterRetry.view.data[0].attachments[0].url, 'data:image/png;base64,AQID');
    assert.deepEqual(result.afterRetry.draft, result.before.draft);
    assert.deepEqual(result.cached, [1, 2, 3]);
    assert.equal(result.reads, 3);
    console.log('SCOPED ATTACHMENT RECOVERY PASS');
  } finally {
    await context.close();
  }
}
