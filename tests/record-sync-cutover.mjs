import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { createApp } from '../server/app.mjs';
import { sha256 } from '../server/record-files.mjs';
import { postgresWorkspace } from '../server/postgres-workspace.mjs';
import { postgresRecordSync } from '../server/record-sync.mjs';
import { installRecordSyncSchema } from '../server/record-sync-schema.mjs';
import browserOptions from './browser.cjs';
import { closeDetail, detailFor, editNote, until } from './record-sync-browser.mjs';

const note = {
  id: 'qa-cutover-note', kind: 'note', name: 'QA peralihan', notes: 'Versi lama',
  legacy: { untouched: [0, false, null] },
};

export async function testWorkspaceCutover(pool) {
  const legacy = await postgresWorkspace(pool);
  const source = await legacy.write(0, [note]);
  await installRecordSyncSchema(pool);
  const repository = postgresRecordSync(pool);
  const app = await createApp(legacy, { recordSync: repository });
  const profile = await mkdtemp(join(tmpdir(), 'simpul-cutover-profile-'));
  const otherProfile = await mkdtemp(join(tmpdir(), 'simpul-pending-rollback-'));
  const errors = [];
  const uploads = [];
  const downloaded = [];
  const operations = [];
  let context;
  try {
    const origin = await app.listen({ host: '127.0.0.1', port: 0 });
    async function open(path = profile) {
      context = await chromium.launchPersistentContext(path, {
        headless: true, args: browserOptions.args, executablePath: browserOptions.executablePath,
        viewport: { width: 390, height: 844 },
      });
      context.on('request', request => {
        const path = new URL(request.url()).pathname;
        if (/^\/api\/records\/files\/[a-f0-9]{64}$/.test(path)) {
          if (request.method() === 'PUT') uploads.push(path);
          if (request.method() === 'GET') downloaded.push(path);
        }
        if (path === '/api/records/operations' && request.method() === 'POST') operations.push(request.postDataJSON());
      });
      const page = context.pages()[0] ?? await context.newPage();
      page.setDefaultTimeout(15000);
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      return page;
    }
    async function restart() {
      await context.close();
      return open();
    }
    const synced = page => page.getByRole('button', { name: 'Status penyimpanan: Tersinkron', exact: true }).waitFor();
    const get = url => app.inject(url);
    const oldUpdate = (revision, data) => app.inject({ method: 'PUT', url: '/api/workspace', payload: { revision, data } });

    assert.equal((await get('/api/records/snapshot')).statusCode, 409);
    let page = await open();
    await (await detailFor(page, note.name)).getByText(note.notes, { exact: true }).waitFor();
    await synced(page);
    await context.setOffline(true);
    await editNote(page, note.name, 'Tersimpan di IndexedDB lama');
    await context.close();
    context = null;
    assert.deepEqual((await legacy.read()).data, [note]);

    const firstStage = await repository.stage(source.revision);
    const authored = { ...note, siteCode: 'perubahan server terakhir' };
    const oldWrite = await oldUpdate(source.revision, [authored]);
    assert.equal(oldWrite.statusCode, 200);
    const movedRevision = oldWrite.json().revision;
    await assert.rejects(repository.activate(source.revision, firstStage.sourceHash), /cutover-source-changed/);
    const stage = await repository.stage(movedRevision);
    assert.notEqual(stage.sourceHash, firstStage.sourceHash);
    await assert.rejects(repository.activate(movedRevision, '0'.repeat(64)), /staged-source-differs/);
    await repository.activate(movedRevision, stage.sourceHash);
    assert.equal((await get('/api/workspace/mode')).json().mode, 'records');
    assert.equal((await oldUpdate(movedRevision, [])).statusCode, 409);
    await assert.rejects(legacy.write(movedRevision, []), error =>
      /workspace-in-record-mode/.test(error.cause?.message || error.message));
    assert.deepEqual((await legacy.read()).data, [authored]);

    page = await open();
    await until(async () => (await repository.readRecord(note.id)).record.notes === 'Tersimpan di IndexedDB lama',
      'Legacy IndexedDB edit did not migrate');
    await (await detailFor(page, note.name)).getByText('Tersimpan di IndexedDB lama', { exact: true }).waitFor();
    await closeDetail(page);
    await synced(page);
    assert.deepEqual((await repository.readRecord(note.id)).record.legacy, note.legacy);
    assert.equal((await repository.readRecord(note.id)).record.siteCode, 'perubahan server terakhir');
    console.log('CUTOVER PASS: unsynced browser edits reconciled and database fenced legacy writers');

    const image = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#563e7c' } })
      .png().toBuffer();
    const hash = sha256(image);
    const filePath = '/api/records/files/' + hash;
    const failed = await app.inject({
      method: 'PUT', url: filePath, payload: Buffer.from('wrong bytes'),
      headers: { 'content-type': 'application/octet-stream', 'x-simpul-source': stage.sourceHash },
    });
    assert.equal(failed.statusCode, 400);
    const detail = await detailFor(page, note.name);
    await detail.getByRole('button', { name: 'Sunting', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Sunting data' });
    await context.setOffline(true);
    await editor.locator('input[type=file]').setInputFiles([
      { name: 'foto-a.png', mimeType: 'image/png', buffer: image },
      { name: 'foto-b.png', mimeType: 'image/png', buffer: image },
    ]);
    await editor.getByText('foto-b.png', { exact: true }).waitFor();
    await editor.getByRole('button', { name: 'Simpan data' }).click();
    await editor.waitFor({ state: 'hidden' });
    await closeDetail(page);
    assert.equal((await get(filePath)).statusCode, 404);

    // Close the browser before the file upload. IndexedDB must have preserved the bytes.
    page = await restart();
    await until(async () => (await repository.readRecord(note.id)).record.attachments?.length === 2,
      'Offline attachment upload did not complete after restart');
    await synced(page);
    assert.deepEqual(uploads, [filePath], 'duplicate attachment bytes must upload only once');
    const attachmentOperation = operations.find(operation => operation.changes[0].files?.length);
    assert.equal(attachmentOperation.changes[0].files.length, 2);
    assert.ok(!JSON.stringify(attachmentOperation).includes('data:image/png;base64,' + image.toString('base64')));
    const packed = (await get('/api/records/snapshot?files=separate')).json();
    assert.equal(packed.records[0].files[0].hash, hash);
    assert.equal(packed.records[0].record.attachments[0].url, undefined);
    const raw = await get(filePath);
    assert.equal(raw.statusCode, 200);
    assert.equal(raw.headers['content-type'], 'application/octet-stream');
    assert.deepEqual(raw.rawPayload, image);
    const thumbnail = await get(filePath + '/thumbnail');
    assert.equal(thumbnail.statusCode, 200);
    assert.equal(thumbnail.headers['content-type'], 'image/webp');
    assert.equal((await sharp(thumbnail.rawPayload).metadata()).width, 320);
    const afterUpload = await detailFor(page, note.name);
    const preview = afterUpload.getByRole('img', { name: 'foto-a.png' });
    await until(() => preview.evaluate(img => img.src.startsWith('blob:') && img.naturalWidth === 320),
      'Detail did not display the generated thumbnail');
    assert.equal(await afterUpload.getByRole('link', { name: 'foto-a.png' }).getAttribute('href'),
      'data:image/png;base64,' + image.toString('base64'));
    await closeDetail(page);
    await editNote(page, note.name, 'Edit kedua dengan lampiran tetap');
    await until(async () => (await repository.readRecord(note.id)).record.notes === 'Edit kedua dengan lampiran tetap',
      'Text-only edit did not sync');
    assert.deepEqual(uploads, [filePath]);
    assert.deepEqual(downloaded, []);
    await synced(page);
    console.log('FILE PASS: offline attachment, one binary upload, reference-only JSON, cached download and 320px thumbnail');

    await context.close();
    context = null;
    // A fresh browser has to fetch the original exactly once, and can have unflushed work at rollback.
    page = await open(otherProfile);
    await synced(page);
    assert.deepEqual(downloaded, [filePath]);
    await context.setOffline(true);
    await editNote(page, note.name, 'Edit offline saat rollback');
    await context.close();
    context = null;

    const confirmed = await repository.snapshot();
    await assert.rejects(repository.rollback(confirmed.cursor - 1, confirmed.sourceHash), /rollback-cursor-changed/);
    const reverted = await repository.rollback(confirmed.cursor, confirmed.sourceHash);
    assert.deepEqual(await repository.rollback(confirmed.cursor, confirmed.sourceHash), reverted);
    assert.deepEqual((await legacy.read()).data, confirmed.records.map(item => item.record));
    assert.equal((await get('/api/records/snapshot')).statusCode, 409);
    const recordWrite = await app.inject({
      method: 'POST', url: '/api/records/operations', payload: {
        operationId: 'after-rollback', sourceHash: confirmed.sourceHash,
        changes: [{ id: note.id, expectedVersion: confirmed.records[0].version, record: note }],
      },
    });
    assert.equal(recordWrite.statusCode, 409);

    page = await open(otherProfile);
    await (await detailFor(page, note.name)).getByText('Edit offline saat rollback', { exact: true }).waitFor();
    await closeDetail(page);
    await page.locator('nav.dock').getByRole('button', { name: 'Lainnya', exact: true }).click();
    const backup = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Ekspor backup JSON' }).click();
    assert.equal(JSON.parse(await readFile(await (await backup).path(), 'utf8')).data[0].notes, 'Edit offline saat rollback');
    assert.equal(await page.evaluate(() => localStorage.getItem('simpul-workspace-mode')), 'records');
    await context.close();
    context = null;

    page = await open();
    await (await detailFor(page, note.name)).getByText('Edit kedua dengan lampiran tetap', { exact: true }).waitFor();
    await closeDetail(page);
    assert.equal(await page.evaluate(() => localStorage.getItem('simpul-workspace-mode')), 'legacy');
    await editNote(page, note.name, 'Ditulis setelah rollback');
    await until(async () => (await legacy.read()).data[0].notes === 'Ditulis setelah rollback', 'Legacy writer did not resume');
    assert.deepEqual((await legacy.read()).data[0].attachments, confirmed.records[0].record.attachments);
    assert.deepEqual(errors, []);
    console.log('ROLLBACK PASS: originals and edits restored, clean browser switched, unsent browser changes retained for export');
  } finally {
    await context?.close();
    await app.close();
    await Promise.all([profile, otherProfile].map(path => rm(path, { recursive: true, force: true })));
  }
}
