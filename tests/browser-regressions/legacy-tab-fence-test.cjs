const { origin, verifyTestServer, launchBrowser } = require('../legacy.cjs');
const assert = require('node:assert/strict');
(async () => {
  await verifyTestServer();
  const initial = (await (await fetch(origin + '/api/workspace')).json()).data;
  const browser = await launchBrowser();
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
  });
  const errors = [];
  try {
    async function pageReady() {
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(origin);
      await page
        .getByRole('button', { name: 'Status penyimpanan: Tersinkron', exact: true })
        .waitFor();
      return page;
    }
    async function newNote(page, name) {
      await page.bringToFront();
      await page.getByRole('button', { name: 'Catatan', exact: true }).click();
      const editor = page.getByRole('dialog', { name: 'Sunting data' });
      await editor.locator('input.field').first().fill(name);
      await editor
        .getByText('Draf tersimpan lokal · belum menjadi data', { exact: true })
        .waitFor();
      return editor;
    }
    async function snapshot(page) {
      return page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const request = indexedDB.open('simpul-fieldbook', 1);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const db = request.result,
                tx = db.transaction('kv', 'readonly'),
                store = tx.objectStore('kv');
              const a = store.get('workspace'),
                b = store.get('workspace-write-token');
              tx.oncomplete = () => {
                db.close();
                resolve({ workspace: a.result, token: b.result });
              };
              tx.onerror = () => {
                db.close();
                reject(tx.error);
              };
            };
          }),
      );
    }
    const first = await pageReady(),
      second = await pageReady();
    const original = await snapshot(first);
    assert.ok(original.token);
    // Both tabs saw the same committed token; prevent server operations while
    // exercising independent local edits. Owner data never enters the harness.
    await context.route('**/api/workspace', (r) => r.abort());
    const a = await newNote(first, 'QA first tab local');
    const b = await newNote(second, 'QA second tab unsaved');
    await first.bringToFront();
    await a.getByRole('button', { name: 'Simpan data' }).click();
    await a.waitFor({ state: 'hidden' });
    const committed = await snapshot(first);
    assert.notEqual(committed.token, original.token);
    assert.ok(committed.workspace.data.some((r) => r.name === 'QA first tab local'));
    await second.bringToFront();
    await b.getByRole('button', { name: 'Simpan data' }).click();
    await b.getByRole('alert').filter({ hasText: 'Tab lain memperbarui data' }).waitFor();
    assert.equal(await b.locator('input.field').first().inputValue(), 'QA second tab unsaved');
    assert.deepEqual(
      await snapshot(second),
      committed,
      'stale tab must not replace workspace or token',
    );
    await second.reload();
    await second.locator('.ctx-resume').waitFor();
    await second.locator('nav.dock').getByRole('button', { name: 'Lainnya', exact: true }).click();
    await second.getByRole('button', { name: 'Draf lokal', exact: true }).click();
    const drafts = second.getByRole('dialog', { name: 'Draf lokal' });
    await drafts.getByText('QA second tab unsaved', { exact: true }).waitFor();
    await drafts.getByRole('button', { name: 'Lanjutkan draf' }).click();
    const resumed = second.getByRole('dialog', { name: 'Sunting data' });
    await resumed.waitFor();
    assert.equal(
      await resumed.locator('input.field').first().inputValue(),
      'QA second tab unsaved',
    );
    await resumed.getByRole('button', { name: 'Simpan data' }).click();
    await resumed.waitFor({ state: 'hidden' });
    const final = await snapshot(second);
    assert.notEqual(final.token, committed.token);
    for (const name of ['QA first tab local', 'QA second tab unsaved'])
      assert.ok(final.workspace.data.some((r) => r.name === name));
    assert.equal(final.workspace.data.length, initial.length + 2);
    assert.deepEqual((await (await fetch(origin + '/api/workspace')).json()).data, initial);
    assert.deepEqual(errors, []);
    console.log('P0-03 LEGACY TAB FENCE PASS (real UI, offline conflict and recovery)');
  } finally {
    await context.close();
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
