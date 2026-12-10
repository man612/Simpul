import assert from 'node:assert/strict';

// Fault injection in an isolated browser context. Real IndexedDB transactions
// roll back; the quota exception is synthetic, not actual device exhaustion.
export async function testScopedStorageFailures(browser, origin) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const url = origin + '/scope-storage-failures.html';
    await page.route(url, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Storage failure recovery</title>',
      }),
    );
    await page.goto(url);
    const result = await page.evaluate(async () => {
      const { offlineScope } = await import('/src/record-sync/scoped-session.js');
      const { openRecordWorkspace } = await import('/src/record-sync/record-store.js');
      const scope = offlineScope({
        deploymentId: 'failure-server',
        accountId: 'failure-account',
        workspaceId: 'failure-workspace',
      });
      const db = await openRecordWorkspace(scope.databaseName, { scopeKey: scope.key });
      const snapshot = async () => ({
        state: await db.state(),
        view: await db.view(),
        draft: await db.readDraft('editor'),
      });
      try {
        await db.initialize({
          cursor: 0,
          sourceHash: 'failure-source',
          records: [
            {
              id: 'r',
              version: 1,
              position: 0,
              record: { id: 'r', kind: 'note', name: 'original' },
            },
          ],
        });
        await db.mutate((rows) => rows.map((r) => ({ ...r, name: 'pending' })));
        await db.prepare(0);
        const revision = await db.writeDraft('editor', null, { name: 'saved draft' });
        const before = await snapshot();
        const put = IDBObjectStore.prototype.put;
        async function attempt(fn, replacement) {
          IDBObjectStore.prototype.put = replacement;
          try {
            await fn();
            return 'unexpected-success';
          } catch (error) {
            return error.name;
          } finally {
            IDBObjectStore.prototype.put = put;
          }
        }
        // A draft put succeeds at request level, then the transaction aborts
        // before commit. Request success must not be reported as a saved draft.
        let requestSucceeded = false;
        const abortedDraft = await attempt(
          () => db.writeDraft('editor', revision, { name: 'not committed' }),
          function (value, key) {
            const request = put.call(this, value, key);
            if (this.name === 'meta' && key === 'draft-v1:editor') {
              request.addEventListener(
                'success',
                () => {
                  requestSucceeded = true;
                  this.transaction.abort();
                },
                { once: true },
              );
            }
            return request;
          },
        );
        const afterDraft = await snapshot();
        // Record store schedules pending puts before the meta state put.
        // Fail at that later call; the real transaction must undo earlier puts.
        let pendingQueued = false;
        const failedRecord = await attempt(
          () => db.mutate((rows) => rows.map((r) => ({ ...r, name: 'must roll back' }))),
          function (value, key) {
            if (this.name === 'pending') pendingQueued = true;
            if (this.name === 'meta' && key === 'state')
              throw new DOMException('Synthetic quota failure', 'QuotaExceededError');
            return put.apply(this, arguments);
          },
        );
        const afterRecord = await snapshot();
        const retry = await db.writeDraft('editor', revision, { name: 'retry' });
        await db.mutate((rows) => rows.map((r) => ({ ...r, name: 'retry record' })));
        const afterRetry = await snapshot();
        return {
          before,
          afterDraft,
          afterRecord,
          afterRetry,
          abortedDraft,
          failedRecord,
          requestSucceeded,
          pendingQueued,
          retry,
        };
      } finally {
        db.close();
      }
    });
    assert.equal(result.requestSucceeded, true, 'fault must occur after real request success');
    assert.equal(result.abortedDraft, 'AbortError');
    assert.deepEqual(result.afterDraft, result.before, 'aborted draft changed persisted state');
    assert.equal(result.pendingQueued, true, 'fault must occur after pending write queued');
    assert.equal(result.failedRecord, 'QuotaExceededError');
    assert.deepEqual(
      result.afterRecord,
      result.before,
      'failed record changed draft, pending edit or outbox',
    );
    assert.deepEqual(result.afterRetry.draft, { revision: result.retry, value: { name: 'retry' } });
    assert.equal(result.afterRetry.view.data[0].name, 'retry record');
    assert.deepEqual(result.afterRetry.state.outbox, result.before.state.outbox);
    console.log('SCOPED STORAGE FAULT RECOVERY PASS (injected faults)');
  } finally {
    await context.close();
  }
}
