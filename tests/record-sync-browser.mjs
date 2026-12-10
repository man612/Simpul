import assert from 'node:assert/strict';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout } from 'node:timers/promises';
import staticPlugin from '@fastify/static';
import Fastify from 'fastify';
import { chromium } from 'playwright';
import browserOptions from './browser.cjs';
import { createOfflineShellDiagnostics } from './offline-shell-diagnostics.mjs';
import { canRetryShellBootstrap } from './offline-shell-retry.mjs';
import { postgresWorkspace } from '../server/postgres-workspace.mjs';
import { installRecordSyncSchema } from '../server/record-sync-schema.mjs';
import { recordSyncRoutes } from '../server/record-sync-api.mjs';
import { postgresRecordSync } from '../server/record-sync.mjs';

const demo = {
  id: 'qa-offline-note', kind: 'note', name: 'QA antrean offline', notes: 'Versi awal',
  legacy: { unchanged: [0, false, null] },
};

export async function until(check, label) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await check();
    if (result) return result;
    await setTimeout(150);
  }
  throw new Error(label);
}

export async function closeDetail(page) {
  const detail = page.getByRole('dialog', { name: 'Detail', exact: true });
  if (await detail.isVisible()) {
    await detail.getByRole('button', { name: 'Tutup', exact: true }).click();
    await detail.waitFor({ state: 'hidden' });
  }
}

export async function detailFor(page, name) {
  await closeDetail(page);
  await page.getByRole('button', { name: 'Cari', exact: true }).click();
  await page.getByRole('textbox', { name: 'Cari data' }).fill(name);
  await page.locator('.record-page').getByText(name, { exact: true }).click();
  const detail = page.getByRole('dialog', { name: 'Detail', exact: true });
  await detail.waitFor();
  return detail;
}

export async function editNote(page, name, value) {
  const detail = await detailFor(page, name);
  await detail.getByRole('button', { name: 'Sunting', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Sunting data' });
  await editor.getByLabel('Catatan / instruksi').fill(value);
  await editor.getByRole('button', { name: 'Simpan data' }).click();
  await editor.waitFor({ state: 'hidden' });
  await closeDetail(page);
}

export async function testOfflineRecordSync(pool) {
  const dist = new URL('../test-results/record-sync-dist/', import.meta.url);
  await access(new URL('index.html', dist)).catch(() => {
    throw new Error('Build the offline test app first with npm run build:record-sync-test');
  });
  const legacy = await postgresWorkspace(pool);
  const source = await legacy.write(0, [demo]);
  await installRecordSyncSchema(pool);
  const repository = postgresRecordSync(pool, { rehearsal: true });
  await repository.stage(source.revision);

  const app = Fastify({ bodyLimit: 25 * 1024 * 1024 });
  const shellDiagnostics = createOfflineShellDiagnostics(app);
  await app.register(recordSyncRoutes, { repository });
  await app.register(staticPlugin, { root: fileURLToPath(dist) });
  let context;
  const errors = [];
  const profile = await mkdtemp(join(tmpdir(), 'simpul-offline-profile-'));
  try {
    const origin = await app.listen({ host: '127.0.0.1', port: 0 });
    const bodyFor = route => route.request().postDataJSON();
    async function start({ offline = false, post, observeShell = false } = {}) {
      context = await chromium.launchPersistentContext(profile, {
        headless: true, args: browserOptions.args, executablePath: browserOptions.executablePath,
        viewport: { width: 390, height: 844 },
      });
      if (post) await context.route('**/api/records/operations', post);
      await context.setOffline(offline);
      const page = context.pages()[0] ?? await context.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', error => errors.push(error.message));
      if (observeShell) await shellDiagnostics.attach(context, page);
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      return page;
    }
    async function stop() {
      await context.close();
      context = null;
    }
    const serverEntry = () => repository.readRecord(demo.id);
    const synced = (page) => page.getByRole('button', { name: 'Status penyimpanan: Tersinkron', exact: true }).waitFor();

    let page = await start({ observeShell: true });
    for (let attempt = 0; ; attempt++) {
      await (await detailFor(page, demo.name)).getByText(demo.notes, { exact: true }).waitFor();
      try {
        await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
        break;
      } catch (error) {
        // Preserve failure evidence; collect only synthetic test
        // lifecycle state and cache counts, not cached payloads or user data.
        const diagnostic = await page.evaluate(async () => {
          const registration = await navigator.serviceWorker.getRegistration();
          const cacheNames = await caches.keys();
          return {
            secureContext: window.isSecureContext,
            controlled: Boolean(navigator.serviceWorker.controller),
            installing: registration?.installing?.state ?? null,
            waiting: registration?.waiting?.state ?? null,
            active: registration?.active?.state ?? null,
            cacheCount: cacheNames.length,
            cachedRequests: await Promise.all(cacheNames.map(async name => (await (await caches.open(name)).keys()).length)),
          };
        }).catch(() => ({ unavailable: true }));
        console.error('OFFLINE SHELL CONTROL TIMEOUT:', JSON.stringify(diagnostic));
        const evidence = await shellDiagnostics.report(dist).catch(() => ({ unavailable: true }));
        console.error('OFFLINE SHELL INSTALL EVIDENCE:', JSON.stringify(evidence));
        // Only this pre-edit bootstrap may recover from a proven transient
        // transport failure. The original 15s controller gate is repeated.
        if (!canRetryShellBootstrap(attempt, diagnostic, evidence)) throw error;
        console.warn('OFFLINE SHELL BOOTSTRAP RETRY: registerSW.js ERR_NETWORK_CHANGED (1/1)');
        shellDiagnostics.restart();
        await page.reload({ waitUntil: 'domcontentloaded' });
      }
    }
    shellDiagnostics.stop();
    await context.setOffline(true);
    await editNote(page, demo.name, 'Tersimpan ketika offline');
    assert.deepEqual((await serverEntry()).record, demo);
    await stop();

    let lost;
    page = await start({
      offline: true,
      async post(route) {
        if (lost) return route.abort();
        const response = await route.fetch();
        lost = { body: bodyFor(route), status: response.status() };
        await route.abort();
      },
    });
    await (await detailFor(page, demo.name)).getByText('Tersimpan ketika offline', { exact: true }).waitFor();
    await closeDetail(page);
    assert.equal((await serverEntry()).version, 1);
    await context.setOffline(false);
    await until(() => lost, 'Expected the staged server to commit a dropped response');
    assert.equal(lost.status, 200);
    assert.equal(lost.body.changes.length, 1);
    assert.equal((await serverEntry()).version, 2);
    assert.equal((await serverEntry()).record.notes, 'Tersimpan ketika offline');
    await context.setOffline(true);
    await editNote(page, demo.name, 'Edit berikutnya tetap tersimpan');
    await stop();

    const posted = [];
    page = await start({ post(route) { posted.push(bodyFor(route)); return route.continue(); } });
    await until(async () => (await serverEntry()).version === 3, 'Expected replay and the newer local edit');
    assert.deepEqual(posted[0], lost.body, 'Replay preserves the exact operation ID and body');
    assert.notEqual(posted[1].operationId, lost.body.operationId);
    assert.equal(posted[1].changes[0].expectedVersion, 2);
    await (await detailFor(page, demo.name)).getByText('Edit berikutnya tetap tersimpan', { exact: true }).waitFor();
    await closeDetail(page);
    await synced(page);
    console.log('OFFLINE RESTART PASS: cached shell, durable changes, lost response replay and subsequent local edit');

    async function serverEdit(patch, operationId) {
      const { record, version } = await serverEntry();
      await repository.apply({ operationId, changes: [{
        id: demo.id, expectedVersion: version, record: { ...record, ...patch },
      }] });
    }
    await context.setOffline(true);
    await editNote(page, demo.name, 'Isi lokal digabung');
    let intercepted = false;
    let stale;
    await context.route('**/api/records/operations', async route => {
      if (intercepted) return route.fallback();
      intercepted = true;
      // Commit after the device has prepared its write but before it reaches PostgreSQL.
      await serverEdit({ name: 'Nama dari server' }, 'qa-remote-disjoint');
      const response = await route.fetch();
      stale = { body: bodyFor(route), status: response.status(), result: await response.json() };
      await route.fulfill({ response });
    });
    await context.setOffline(false);
    await until(async () => (await serverEntry()).version === 5, 'Expected automatic rebase of disjoint edits');
    assert.equal(stale?.status, 409);
    assert.equal(stale.result.error, 'record-version-conflict');
    assert.equal(stale.body.changes[0].expectedVersion, 3);
    assert.equal(posted.at(-1).changes[0].expectedVersion, 4);
    assert.notEqual(posted.at(-1).operationId, stale.body.operationId);
    assert.deepEqual((await serverEntry()).record.legacy, demo.legacy);
    assert.equal((await serverEntry()).record.name, 'Nama dari server');
    assert.equal((await serverEntry()).record.notes, 'Isi lokal digabung');
    await (await detailFor(page, 'Nama dari server')).getByText('Isi lokal digabung', { exact: true }).waitFor();
    await closeDetail(page);
    await synced(page);

    await context.setOffline(true);
    await editNote(page, 'Nama dari server', 'Pilihan isi lokal');
    await serverEdit({ notes: 'Isi server bertabrakan' }, 'qa-remote-conflict');
    await context.setOffline(false);
    await page.locator('nav.dock').getByRole('button', { name: 'Lainnya', exact: true }).click();
    await page.getByText('Perubahan bertabrakan (1)', { exact: true }).waitFor();
    assert.equal((await serverEntry()).record.notes, 'Isi server bertabrakan');
    await page.getByRole('button', { name: 'Pakai lokal', exact: true }).click();
    await until(async () => (await serverEntry()).version === 7, 'Expected the chosen conflict resolution to sync');
    assert.equal((await serverEntry()).record.notes, 'Pilihan isi lokal');
    await synced(page);

    const store = await page.evaluate(async () => {
      const open = indexedDB.open('simpul-record-workspace');
      const connection = await new Promise((resolve, reject) => {
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const tx = connection.transaction(['meta', 'confirmed', 'pending'], 'readonly');
      const read = request => new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const [state, confirmed, pending] = await Promise.all([
          read(tx.objectStore('meta').get('state')),
          read(tx.objectStore('confirmed').getAll()),
          read(tx.objectStore('pending').getAll()),
        ]);
        return { state, confirmed, pending };
      } finally {
        connection.close();
      }
    });
    assert.equal(store.state.cursor, 6);
    assert.equal(store.state.outbox, null);
    assert.deepEqual(store.confirmed, [await serverEntry()]);
    assert.deepEqual(store.pending, []);
    assert.deepEqual((await legacy.read()).data, [demo]);
    assert.deepEqual(errors, []);
    console.log('CONFLICT PASS: stale write rebase, existing conflict UI, atomic local cursor and empty outbox');
  } finally {
    await context?.close();
    await app.close();
    await rm(profile, { recursive: true, force: true });
  }
}
