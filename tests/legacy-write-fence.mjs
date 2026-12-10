import assert from 'node:assert/strict';

export async function testLegacyWriteFence(browser, origin) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const url = origin + '/legacy-write-fence.html';
    await page.route(url, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Legacy write fence</title>',
      }),
    );
    await page.goto(url);
    const result = await page.evaluate(async () => {
      const { load, persist, freezeLegacyWorkspace, resumeLegacyWorkspace, assertLocalToken } =
        await import('/src/store.js');
      const base = {
        data: [{ id: 'a', kind: 'note', name: 'Original' }],
        base: [],
        revision: 0,
        dirty: true,
        conflicts: [],
      };
      // Seed an old-format snapshot without a token, on this disposable origin.
      await new Promise((resolve, reject) => {
        const request = indexedDB.open('simpul-fieldbook', 1);
        request.onsuccess = () => {
          const db = request.result,
            tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(base, 'workspace');
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => {
            db.close();
            reject(tx.error);
          };
        };
        request.onerror = () => reject(request.error);
      });
      const initial = await load();
      const a = { ...base, data: [{ ...base.data[0], name: 'A' }] },
        b = { ...base, data: [{ ...base.data[0], name: 'B' }] };
      const results = await Promise.allSettled([
        persist(a, initial.token),
        persist(b, initial.token),
      ]);
      const committed = await load();
      const winner = results.findIndex((r) => r.status === 'fulfilled');
      const failures = results.filter((r) => r.status === 'rejected').map((r) => r.reason.code);
      let failedWrite;
      const original = IDBObjectStore.prototype.put;
      try {
        IDBObjectStore.prototype.put = function (value, key) {
          if (key === 'workspace-write-token')
            throw new DOMException('synthetic quota', 'QuotaExceededError');
          return original.call(this, value, key);
        };
        await persist({ ...committed.snapshot, dirty: false }, committed.token);
      } catch (error) {
        failedWrite = error.name;
      } finally {
        IDBObjectStore.prototype.put = original;
      }
      const afterFault = await load();
      await freezeLegacyWorkspace();
      let frozenError;
      try {
        await persist(b, committed.token);
      } catch (error) {
        frozenError = error.message;
      }
      await resumeLegacyWorkspace(null, false);
      const resumed = await load();
      let staleError;
      try {
        await assertLocalToken(committed.token);
      } catch (error) {
        staleError = error.code;
      }
      return {
        initial,
        committed,
        winner,
        failures,
        failedWrite,
        afterFault,
        frozenError,
        resumed,
        staleError,
      };
    });
    assert.equal(result.initial.token, null);
    assert.equal(result.initial.snapshot.data[0].name, 'Original');
    assert.ok([0, 1].includes(result.winner));
    assert.deepEqual(result.failures, ['stale-local-workspace']);
    assert.equal(result.committed.snapshot.data[0].name, result.winner === 0 ? 'A' : 'B');
    assert.equal(result.failedWrite, 'QuotaExceededError');
    assert.deepEqual(result.afterFault, result.committed);
    assert.match(result.frozenError, /dibekukan/);
    assert.deepEqual(result.resumed.snapshot, result.committed.snapshot);
    assert.notEqual(result.resumed.token, result.committed.token);
    assert.equal(result.staleError, 'stale-local-workspace');
    console.log(
      'LEGACY WRITE FENCE PASS (real IndexedDB concurrent commits, injected fault and rollback)',
    );
  } finally {
    await context.close();
  }
}
