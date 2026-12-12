const { origin, verifyTestServer } = require('../legacy.cjs');
const { chromium } = require('playwright');
const { args, executablePath } = require('../browser.cjs');
const { mkdtemp, rm, readFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
(async () => {
  await verifyTestServer();
  const initial = await (await fetch(origin + '/api/workspace')).json();
  const project = initial.data.find(
    (r) => r.kind === 'project' && r.name.includes('Klinik Arunika'),
  );
  const floor = initial.data.find((r) => r.kind === 'floor' && r.projectId === project.id);
  assert.ok(floor);
  const profile = await mkdtemp(join(tmpdir(), 'simpul-editor-profile-'));
  const start = () =>
    chromium.launchPersistentContext(profile, {
      headless: true,
      args,
      executablePath,
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
    });
  let context;
  try {
    context = await start();
    let page = context.pages()[0] ?? (await context.newPage());
    const errors = [];
    const observe = (p) => {
      p.on('pageerror', (e) => errors.push(e.message));
      p.setDefaultTimeout(20000);
    };
    observe(page);
    await page.goto(origin);
    await page.locator('.ctx-resume').waitFor();
    await page.getByRole('button', { name: 'Catatan', exact: true }).click();
    let editor = page.getByRole('dialog', { name: 'Sunting data' });
    await editor.locator('input.field').first().fill('QA durable draft');
    await editor.getByLabel('Catatan / instruksi').fill('Draft remains offline');
    await editor.getByText('Draf tersimpan lokal · belum menjadi data', { exact: true }).waitFor();
    await context.close();
    context = null;
    // Re-launch Chromium with the same on-disk profile; API unavailable.
    context = await start();
    await context.route('**/api/workspace', (r) => r.abort());
    page = context.pages()[0] ?? (await context.newPage());
    observe(page);
    await page.goto(origin);
    await page.locator('.ctx-resume').waitFor();
    await page.locator('nav.dock').getByRole('button', { name: 'Lainnya', exact: true }).click();
    await page.getByRole('button', { name: 'Draf lokal', exact: true }).click();
    let drafts = page.getByRole('dialog', { name: 'Draf lokal' });
    await drafts.getByText('QA durable draft', { exact: true }).waitFor();
    const downloading = page.waitForEvent('download');
    await drafts.getByRole('button', { name: 'Ekspor draf pemulihan' }).click();
    const download = await downloading;
    const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(exported.format, 'simpul-editor-recovery');
    assert.equal(exported.draft.name, 'QA durable draft');
    assert.equal(exported.draft.notes, 'Draft remains offline');
    assert.equal(exported.existing, false);
    await drafts.getByRole('button', { name: 'Lanjutkan draf' }).click();
    editor = page.getByRole('dialog', { name: 'Sunting data' });
    await editor.waitFor();
    assert.equal(await editor.locator('input.field').first().inputValue(), 'QA durable draft');
    assert.equal(
      await editor.getByLabel('Catatan / instruksi').inputValue(),
      'Draft remains offline',
    );
    await editor.getByLabel('Catatan / instruksi').fill('Updated while offline');
    await editor.getByText('Draf tersimpan lokal · belum menjadi data', { exact: true }).waitFor();
    await editor.getByRole('button', { name: 'Tutup', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Buang perubahan' })
      .getByRole('button', { name: 'Simpan draf & tutup', exact: true })
      .click();
    await editor.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Draf lokal', exact: true }).click();
    await drafts.getByRole('button', { name: 'Lanjutkan draf' }).click();
    await editor.waitFor();
    assert.equal(
      await editor.getByLabel('Catatan / instruksi').inputValue(),
      'Updated while offline',
    );
    await editor.getByRole('button', { name: 'Tutup', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Buang perubahan' })
      .getByRole('button', { name: 'Buang', exact: true })
      .click();
    await editor.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Draf lokal', exact: true }).click();
    await drafts.getByText('Belum ada draf tersimpan.', { exact: true }).waitFor();
    await drafts.getByRole('button', { name: 'Tutup', exact: true }).click();
    await drafts.waitFor({ state: 'hidden' });
    assert.deepEqual(
      (await (await fetch(origin + '/api/workspace')).json()).data,
      initial.data,
      'draft modified server records',
    );
    console.log('P0-04 UI DRAFT RECOVERY PASS (persistent browser restart and export)');
    // Known synthetic project/floor: actual SVG projection, calibration and
    // no persisted coordinate migration. No real user data is touched.
    await context.unroute('**/api/workspace');
    await page.locator('nav.dock').getByRole('button', { name: 'Proyek', exact: true }).click();
    await page.locator('.ctx-project-card').filter({ hasText: 'Klinik Arunika' }).first().click();
    await page.getByRole('button', { name: 'Buka ruang kerja visual' }).click();
    const plan = page.locator('.v-plan');
    await plan.waitFor();
    const ratio = await plan.evaluate(
      (svg) => svg.viewBox.baseVal.width / svg.viewBox.baseVal.height,
    );
    assert.ok(Math.abs(ratio - Number(floor.width) / Number(floor.height)) < 1e-8);
    await page.getByRole('button', { name: 'Rute', exact: true }).click();
    const studio = page.locator('.mapwrap svg');
    await studio.waitFor();
    assert.ok(
      Math.abs(
        (await studio.evaluate((s) => s.viewBox.baseVal.width / s.viewBox.baseVal.height)) - ratio,
      ) < 1e-8,
    );
    await page.getByRole('button', { name: 'Skala', exact: true }).click();
    await studio.scrollIntoViewIfNeeded();
    const at = async (x, y) =>
      studio.evaluate(
        (svg, [x, y]) => {
          const p = svg.createSVGPoint();
          p.x = (svg.viewBox.baseVal.width * x) / 100;
          p.y = (svg.viewBox.baseVal.height * y) / 100;
          const q = p.matrixTransform(svg.getScreenCTM());
          return { x: q.x, y: q.y };
        },
        [x, y],
      );
    for (const x of [25, 75]) {
      const p = await at(x, 50);
      await page.mouse.click(p.x, p.y);
    }
    await page.getByText(/2\/2 titik/).waitFor();
    await page.getByLabel('Jarak nyata (m)').fill(String(Number(floor.width)));
    const apply = page.getByRole('button', { name: 'Terapkan skala referensi' });
    assert.equal(await apply.isEnabled(), true);
    await apply.click();
    await page.getByText(/Skala dua titik/).waitFor();
    let saved;
    for (let i = 0; i < 60; i++) {
      const data = (await (await fetch(origin + '/api/workspace')).json()).data;
      saved = data.find((r) => r.id === floor.id);
      if (saved.planScale) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.equal(saved.planScale.method, 'two-point-uniform');
    assert.ok(Math.abs(saved.width / Number(floor.width) - 2) < 0.001);
    assert.ok(Math.abs(saved.height / Number(floor.height) - 2) < 0.001);
    const after = (await (await fetch(origin + '/api/workspace')).json()).data;
    assert.deepEqual(
      after.filter((r) => r.id !== floor.id),
      initial.data.filter((r) => r.id !== floor.id),
    );
    // Use the new two-distance mode in the same disposable workspace.
    await page.getByRole('button', { name: 'Skala', exact: true }).click();
    const axes = page.getByRole('button', { name: 'Kalibrasi dua jarak independen' });
    assert.equal(await axes.getAttribute('aria-pressed'), 'false');
    await axes.click();
    assert.equal(await axes.getAttribute('aria-pressed'), 'true');
    await page.getByText(/0\/4 titik/).waitFor();
    await page.getByLabel('Jarak nyata kedua (m)').waitFor();
    await studio.scrollIntoViewIfNeeded();
    for (const [x, y] of [
      [25, 50],
      [75, 50],
      [50, 25],
      [50, 75],
    ]) {
      const p = await at(x, y);
      await page.mouse.click(p.x, p.y);
    }
    await page.getByText(/4\/4 titik/).waitFor();
    await page.getByLabel('Jarak nyata (m)', { exact: true }).fill('15');
    await page.getByLabel('Jarak nyata kedua (m)').fill('5');
    assert.equal(await apply.isEnabled(), true);
    await apply.click();
    await page.getByText(/Skala dua jarak/).waitFor();
    let axisSaved;
    for (let i = 0; i < 60; i++) {
      const data = (await (await fetch(origin + '/api/workspace')).json()).data;
      axisSaved = data.find((r) => r.id === floor.id);
      if (axisSaved.planScale?.method === 'two-distance-axes') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.equal(axisSaved.planScale.method, 'two-distance-axes');
    assert.ok(Math.abs(axisSaved.width - 30) < 0.001);
    assert.ok(Math.abs(axisSaved.height - 10) < 0.001);
    const finalData = (await (await fetch(origin + '/api/workspace')).json()).data;
    assert.deepEqual(
      finalData.filter((r) => r.id !== floor.id),
      initial.data.filter((r) => r.id !== floor.id),
    );
    assert.equal(errors.length, 0, errors.join(';'));
    console.log('P0-05 UI PLAN SCALE PASS (uniform and independent axes)');
  } finally {
    if (context) await context.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
