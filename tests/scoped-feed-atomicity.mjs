import assert from 'node:assert/strict';

export async function testScopedFeedAtomicity(browser, origin) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const url = origin + '/scope-feed-atomicity.html';
    await page.route(url, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Feed atomicity</title>',
      }),
    );
    await page.goto(url);
    const result = await page.evaluate(async () => {
      const { offlineScope } = await import('/src/record-sync/scoped-session.js');
      const { openRecordWorkspace } = await import('/src/record-sync/record-store.js');
      const scope = offlineScope({
        deploymentId: 'feed-server',
        accountId: 'feed-account',
        workspaceId: 'feed-workspace',
      });
      const db = await openRecordWorkspace(scope.databaseName, { scopeKey: scope.key });
      const row = (id, name, version = 1) => ({
        id,
        version,
        position: id === 'a' ? 0 : 1,
        record: { id, kind: 'note', name },
      });
      const snapshot = async () => ({
        state: await db.state(),
        view: await db.view(),
        draft: await db.readDraft('editor'),
      });
      try {
        const badSnapshot = {
          cursor: 0,
          sourceHash: 'feed-source',
          records: [row('a', 'original'), { ...row('b', 'bad'), position: 0 }],
        };
        let initialError;
        try {
          await db.initialize(badSnapshot);
        } catch (error) {
          initialError = error.message;
        }
        const uninitialized = await snapshot();
        await db.initialize({
          cursor: 0,
          sourceHash: 'feed-source',
          records: [row('a', 'original'), row('b', 'original B')],
        });
        await db.writeDraft('editor', null, { name: 'unsaved draft' });
        await db.mutate((rows) =>
          rows.map((r) => (r.id === 'a' ? { ...r, name: 'sent edit' } : r)),
        );
        const outbox = await db.prepare(0);
        await db.acknowledge(outbox.operationId, { cursor: 1 });
        await db.mutate((rows) =>
          rows.map((r) => (r.id === 'a' ? { ...r, name: 'newer local edit' } : r)),
        );
        const before = await snapshot();
        const makePage = (secondVersion, name = 'sent edit', sourceHash = 'feed-source') => ({
          sourceHash,
          head: 2,
          cursor: 2,
          batches: [
            { cursor: 1, changes: [row('a', name, 2)] },
            { cursor: 2, changes: [row('b', 'remote B', secondVersion)] },
          ],
        });
        const errors = [];
        const preserved = [];
        for (const invalid of [
          makePage(2, 'wrong receipt'),
          makePage(3),
          makePage(2, 'sent edit', 'wrong-source'),
          {
            ...makePage(2),
            batches: [
              makePage(2).batches[0],
              { cursor: 2, changes: [{ ...row('b', 'remote B', 2), position: 9 }] },
            ],
          },
          { ...makePage(2), batches: [makePage(2).batches[0], { cursor: 2, changes: [] }] },
        ]) {
          try {
            await db.applyPage(0, invalid);
            errors.push('unexpected-success');
          } catch (error) {
            errors.push(error.message);
          }
          preserved.push(await snapshot());
        }
        const applied = await db.applyPage(0, makePage(2));
        const after = await snapshot();
        const stalePage = await db.applyPage(0, makePage(2));
        const afterStale = await snapshot();
        const next = await db.prepare(2);
        return {
          initialError,
          uninitialized,
          before,
          errors,
          preserved,
          applied,
          after,
          stalePage,
          afterStale,
          next,
          oldId: outbox.operationId,
        };
      } finally {
        db.close();
      }
    });
    assert.deepEqual(result.errors, [
      'Isi perubahan berbeda dari tanda terima.',
      'Versi rekaman terputus.',
      'Sumber sinkronisasi berubah.',
      'Posisi rekaman berubah.',
      'Isi rekaman sinkronisasi tidak valid.',
    ]);
    assert.equal(result.initialError, 'Isi rekaman sinkronisasi tidak valid.');
    assert.equal(result.uninitialized.view.ready, false);
    assert.deepEqual(result.uninitialized.view.data, []);
    for (const state of result.preserved) assert.deepEqual(state, result.before);
    assert.equal(result.applied, true);
    assert.equal(result.after.state.cursor, 2);
    assert.equal(result.after.state.outbox, null);
    assert.equal(result.after.view.dirty, true);
    assert.deepEqual(
      result.after.view.data.map((r) => r.name),
      ['newer local edit', 'remote B'],
    );
    assert.deepEqual(result.after.draft, result.before.draft);
    assert.equal(result.stalePage, false);
    assert.deepEqual(result.afterStale, result.after);
    assert.notEqual(result.next.operationId, result.oldId);
    assert.deepEqual(result.next.changes, [
      { id: 'a', expectedVersion: 2, record: { id: 'a', kind: 'note', name: 'newer local edit' } },
    ]);
    console.log('SCOPED FEED ATOMICITY PASS');
  } finally {
    await context.close();
  }
}
