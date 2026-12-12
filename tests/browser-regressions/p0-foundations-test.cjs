const { origin, verifyTestServer } = require('../legacy.cjs');
const { chromium } = require('playwright');
const { args, executablePath } = require('../browser.cjs');
const { mkdtemp, rm, readFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

// A real browser click has finite CSS-pixel resolution. Check each persisted
// point against the intended point and its measured screen scale, then check
// the actual reference distance independently of the application solver.
function checkReference(reference, picks, floor, distance) {
  assert.equal(reference.distanceM, distance);
  const errors = [0, 0];
  for (const [i, point] of [reference.a, reference.b].entries()) {
    for (const axis of [0, 1]) {
      const { target, error } = picks[i];
      assert.ok(
        Math.abs(point[axis] - target[axis]) <= error[axis],
        JSON.stringify({ point, target, error, axis }),
      );
      errors[axis] += error[axis] / 100;
    }
  }
  const dx = ((reference.b[0] - reference.a[0]) * floor.width) / 100;
  const dy = ((reference.b[1] - reference.a[1]) * floor.height) / 100;
  assert.ok(Math.abs(Math.hypot(dx, dy) - distance) <= 1e-8 * distance);
  return errors;
}

function checkRange(value, min, max) {
  assert.ok(value >= min && value <= max, JSON.stringify({ value, min, max }));
}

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
    const pickPosition = (svg, [x, y]) => {
      const p = svg.createSVGPoint();
      const { width, height } = svg.viewBox.baseVal;
      p.x = (width * x) / 100;
      p.y = (height * y) / 100;
      const m = svg.getScreenCTM();
      const q = p.matrixTransform(m);
      const rect = svg.getBoundingClientRect();
      return {
        position: { x: q.x - rect.left, y: q.y - rect.top },
        error: [
          100 / (width * Math.hypot(m.a, m.b)) + 0.001,
          100 / (height * Math.hypot(m.c, m.d)) + 0.001,
        ],
      };
    };
    const pickPoints = async (targets) => {
      const picks = [];
      for (const target of targets) {
        const pick = await studio.evaluate(pickPosition, target);
        assert.ok(pick.error.every((value) => Number.isFinite(value) && value < 2));
        // Locator actionability checks include actual hit testing and scrolling.
        // Raw page.mouse.click could silently hit the sticky toolbar or dock.
        console.log('P0-05 pick', JSON.stringify({ target, ...pick }));
        await studio.click({ position: pick.position });
        picks.push({ target, error: pick.error });
        await page.getByText(new RegExp(picks.length + '/' + targets.length + ' titik')).waitFor();
      }
      return picks;
    };
    const uniformPicks = await pickPoints([
      [25, 50],
      [75, 50],
    ]);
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
    const revision = 'sha256:' + createHash('sha256').update(floor.background).digest('hex');
    assert.equal(saved.planScale.referenceSource.revision, revision);
    assert.equal(saved.planScale.referenceSource.projection, 'contain');
    console.log('P0-05 uniform result', JSON.stringify(saved.planScale));
    const [uniformX, uniformY] = checkReference(
      saved.planScale,
      uniformPicks,
      saved,
      Number(floor.width),
    );
    assert.equal(saved.width, saved.planScale.width);
    assert.equal(saved.height, saved.planScale.height);
    assert.ok(Math.abs(saved.width / saved.height - ratio) <= 1e-8 * ratio);
    const longest = Math.hypot(floor.width * (0.5 + uniformX), floor.height * uniformY);
    const minFactor = Number(floor.width) / longest;
    const maxFactor = 1 / (0.5 - uniformX);
    checkRange(saved.width / floor.width, minFactor, maxFactor);
    checkRange(saved.height / floor.height, minFactor, maxFactor);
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
    const axisPicks = await pickPoints([
      [25, 50],
      [75, 50],
      [50, 25],
      [50, 75],
    ]);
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
    assert.equal(axisSaved.planScale.referenceSource.revision, revision);
    await page.getByText(/Rasio bidang berubah sejak kalibrasi gambar/).waitFor();
    console.log('P0-05 independent result', JSON.stringify(axisSaved.planScale));
    assert.equal(axisSaved.width, axisSaved.planScale.width);
    assert.equal(axisSaved.height, axisSaved.planScale.height);
    const { first, second } = axisSaved.planScale;
    const [ex, ey] = checkReference(first, axisPicks.slice(0, 2), axisSaved, 15);
    const [fx, fy] = checkReference(second, axisPicks.slice(2), axisSaved, 5);
    // Nominal 30 x 10 m still has a bounded expectation. Derive limits from
    // the measured pixel uncertainty of the two intended half-axis segments.
    const maxWidth = 15 / (0.5 - ex);
    const maxHeight = 5 / (0.5 - fy);
    const minWidth = Math.sqrt(Math.max(0, 15 ** 2 - (ey * maxHeight) ** 2)) / (0.5 + ex);
    const minHeight = Math.sqrt(Math.max(0, 5 ** 2 - (fx * maxWidth) ** 2)) / (0.5 + fy);
    checkRange(axisSaved.width, minWidth, maxWidth);
    checkRange(axisSaved.height, minHeight, maxHeight);
    const finalData = (await (await fetch(origin + '/api/workspace')).json()).data;
    assert.deepEqual(
      finalData.filter((r) => r.id !== floor.id),
      initial.data.filter((r) => r.id !== floor.id),
    );
    const replacement = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10"/></svg>',
    );
    const newImage = 'data:image/svg+xml;base64,' + replacement.toString('base64');
    await page.locator('input[type=file][accept="image/*"]').setInputFiles({
      name: 'synthetic-revision.svg',
      mimeType: 'image/svg+xml',
      buffer: replacement,
    });
    await page.getByText(/Gambar berubah sejak kalibrasi/).waitFor();
    let replaced;
    for (let i = 0; i < 60; i++) {
      const data = (await (await fetch(origin + '/api/workspace')).json()).data;
      replaced = data.find((r) => r.id === floor.id);
      if (replaced.background === newImage) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.equal(replaced.background, newImage);
    assert.deepEqual(replaced.planScale, axisSaved.planScale);
    assert.equal(replaced.width, axisSaved.width);
    assert.equal(replaced.height, axisSaved.height);
    const revisedData = (await (await fetch(origin + '/api/workspace')).json()).data;
    assert.deepEqual(
      revisedData.filter((r) => r.id !== floor.id),
      initial.data.filter((r) => r.id !== floor.id),
    );
    await page.getByRole('button', { name: 'Selaraskan gambar denah', exact: true }).click();
    const registration = page.getByRole('region', { name: 'Registrasi gambar denah' });
    await registration.getByRole('button', { name: 'Titik A', exact: true }).waitFor();
    const applyRegistration = registration.getByRole('button', { name: 'Simpan penyelarasan' });
    assert.equal(await applyRegistration.isEnabled(), false);
    // 20x10 source: rotate 90 degrees, scale to 4x2 m, translate within the floor.
    const targets = [
      ['A', [0, 0, 20, 10]],
      ['B', [100, 0, 20, 10 + (100 * 4) / replaced.height]],
      ['C', [0, 100, 20 - (100 * 2) / replaced.width, 10]],
    ];
    for (const [label, values] of targets) {
      await registration.getByRole('button', { name: 'Titik ' + label, exact: true }).click();
      for (const [i, field] of ['Gambar X', 'Gambar Y', 'Lantai X', 'Lantai Y'].entries()) {
        await registration
          .getByLabel(label + ' ' + field + ' (%)', { exact: true })
          .fill(String(values[i]));
      }
    }
    await registration.getByLabel('Toleransi titik C (m)').fill('0.01');
    await registration.getByText(/Selisih titik C: 0.000 m/).waitFor();
    assert.equal(await applyRegistration.isEnabled(), true);
    await applyRegistration.click();
    await registration.waitFor({ state: 'hidden' });
    await studio.locator('image[data-plan-registration="registered"]').waitFor();
    let registered;
    for (let i = 0; i < 60; i++) {
      const data = (await (await fetch(origin + '/api/workspace')).json()).data;
      registered = data.find((r) => r.id === floor.id);
      if (registered.planRegistration) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.equal(
      registered.planRegistration.image.revision,
      'sha256:' + createHash('sha256').update(newImage).digest('hex'),
    );
    assert.deepEqual(
      [registered.planRegistration.image.width, registered.planRegistration.image.height],
      [20, 10],
    );
    assert.deepEqual(registered.planScale, replaced.planScale);
    await page.getByRole('button', { name: 'Kembali', exact: true }).click();
    await page.locator('.page-workspace .v-tabs').waitFor();
    const selectedFloor = page.locator('.page-workspace .v-floor-row .animated-select-trigger');
    await selectedFloor.getByText(floor.name, { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Model 3D', exact: true }).click();
    const scene = page.locator('.scene-canvas');
    await scene.locator('canvas').waitFor();
    await page.getByText('Gambar selaras 2D/3D', { exact: true }).waitFor();
    assert.equal(await scene.getAttribute('data-plan-image-status'), 'registered');
    const actualCorners = JSON.parse(await scene.getAttribute('data-plan-image-corners'));
    const x = -0.3 * registered.width;
    const z = -0.4 * registered.height;
    const expectedCorners = [
      [x, z],
      [x, z + 4],
      [x - 2, z + 4],
      [x - 2, z],
    ];
    assert.equal(actualCorners.length, 4);
    actualCorners.forEach((corner, i) => {
      for (let j = 0; j < 2; j++) assert.ok(Math.abs(corner[j] - expectedCorners[i][j]) < 1e-5);
    });
    await page.getByRole('button', { name: 'Denah', exact: true }).click();
    await page.getByRole('button', { name: 'Rute', exact: true }).click();
    await studio.waitFor();
    const changedImage = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><circle cx="5" cy="5" r="3"/></svg>',
    );
    await page.locator('input[type=file][accept="image/*"]').setInputFiles({
      name: 'synthetic-after-registration.svg',
      mimeType: 'image/svg+xml',
      buffer: changedImage,
    });
    await page.getByText(/Penyelarasan lama tidak berlaku/).waitFor();
    // Navigate immediately, without relying on remote sync to restore record order.
    await page.getByRole('button', { name: 'Kembali', exact: true }).click();
    await page.locator('.page-workspace .v-tabs').waitFor();
    await selectedFloor.getByText(floor.name, { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Model 3D', exact: true }).click();
    await scene.locator('canvas').waitFor();
    await page.getByText('Gambar tanpa penyelarasan', { exact: true }).waitFor();
    assert.equal(await scene.getAttribute('data-plan-image-status'), 'stale');
    assert.equal(await scene.getAttribute('data-plan-image-corners'), null);
    const changedURI = 'data:image/svg+xml;base64,' + changedImage.toString('base64');
    let finalRegistered;
    for (let i = 0; i < 60; i++) {
      finalRegistered = (await (await fetch(origin + '/api/workspace')).json()).data;
      if (finalRegistered.find((r) => r.id === floor.id)?.background === changedURI) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const finalFloor = finalRegistered.find((r) => r.id === floor.id);
    assert.equal(finalFloor.background, changedURI);
    assert.deepEqual(finalFloor.planRegistration, registered.planRegistration);
    assert.deepEqual(finalFloor.planScale, registered.planScale);
    assert.deepEqual(
      finalRegistered.filter((r) => r.id !== floor.id),
      initial.data.filter((r) => r.id !== floor.id),
    );
    // Keep earlier geometry non-mutation assertions; now explicitly save a cable estimate.
    const endpoints = new Map(
      initial.data
        .filter((r) => r.kind === 'device' && r.floorId === floor.id)
        .map((r) => [r.id, r]),
    );
    const targetCable = initial.data.find(
      (r) =>
        r.kind === 'cable' &&
        endpoints.has(r.from) &&
        endpoints.has(r.to) &&
        !r.route3d &&
        Array.isArray(r.route) &&
        r.route.every((p) => Array.isArray(p) && p.length === 2) &&
        endpoints.get(r.from).x !== endpoints.get(r.to).x,
    );
    assert.ok(targetCable);
    await page.getByRole('button', { name: 'Denah', exact: true }).click();
    await page.getByRole('button', { name: 'Rute', exact: true }).click();
    await studio.waitFor();
    const chooseCable = async () => {
      await page.locator('.maptoolbar').getByRole('button', { name: 'Rute', exact: true }).click();
      await page.getByRole('button', { name: 'Kabel', exact: true }).click();
      await page.getByRole('option', { name: targetCable.name, exact: true }).click();
    };
    await chooseCable();
    await page.getByText(/Estimasi lama atau manual/).waitFor();
    await page.getByRole('button', { name: 'Simpan rute', exact: true }).click();
    const readCable = async (predicate) => {
      let row;
      for (let i = 0; i < 60; i++) {
        row = (await (await fetch(origin + '/api/workspace')).json()).data.find(
          (r) => r.id === targetCable.id,
        );
        if (predicate(row)) return row;
        await new Promise((r) => setTimeout(r, 200));
      }
      assert.fail('Cable estimate did not persist: ' + JSON.stringify(row));
    };
    const estimateSaved = await readCable((r) => r.estimateBasis?.version === 1);
    assert.equal(estimateSaved.estimateBasis.method, 'horizontal');
    assert.equal(estimateSaved.actual, targetCable.actual);
    assert.equal(estimateSaved.slack, targetCable.slack);
    await chooseCable();
    await page.getByText(/Estimasi sesuai data saat ini/).waitFor();
    await page.getByRole('button', { name: 'Skala', exact: true }).click();
    await studio.scrollIntoViewIfNeeded();
    await pickPoints([
      [25, 50],
      [75, 50],
    ]);
    await page.getByLabel('Jarak nyata (m)').fill(String(finalFloor.width));
    await apply.click();
    await page.getByText(/Skala dua titik/).waitFor();
    await chooseCable();
    await page.getByText(/Estimasi lama perlu diperiksa/).waitFor();
    assert.deepEqual(await readCable(() => true), estimateSaved);
    await page.getByRole('button', { name: 'Simpan rute', exact: true }).click();
    const refreshed = await readCable(
      (r) => r.estimateBasis?.dimensions[0] !== estimateSaved.estimateBasis.dimensions[0],
    );
    assert.ok(refreshed.estimate > estimateSaved.estimate);
    assert.equal(refreshed.actual, targetCable.actual);
    assert.equal(refreshed.slack, targetCable.slack);
    await chooseCable();
    await page.getByText(/Estimasi sesuai data saat ini/).waitFor();
    console.log(
      'P0-05 CABLE ESTIMATE PASS (explicit save, stale after calibration, refresh, actual and reserve preserved)',
    );
    await page.getByRole('button', { name: 'Kembali', exact: true }).click();
    await page.locator('.page-workspace .v-tabs').waitFor();
    await selectedFloor.getByText(floor.name, { exact: true }).waitFor();
    const cablePath = page
      .locator('.v-plan')
      .getByRole('button', { name: targetCable.name, exact: true });
    await cablePath.waitFor();
    await cablePath.press('Enter');
    const routeEditor = page
      .locator('.eng-card')
      .filter({ has: page.getByRole('heading', { name: 'Jalur kabel 3D' }) });
    await routeEditor.waitFor();
    await routeEditor.getByText(/Estimasi sesuai data saat ini/).waitFor();
    await routeEditor.getByRole('button', { name: 'Tambah belokan 3D' }).click();
    await routeEditor.getByRole('button', { name: 'Simpan rute 3D', exact: true }).click();
    const spatial = await readCable((r) => r.estimateBasis?.method === 'route-3d');
    assert.equal(spatial.route3d.length, refreshed.route.length + 1);
    assert.deepEqual(spatial.route3d, spatial.estimateBasis.points);
    assert.deepEqual(
      spatial.route,
      spatial.route3d.map((p) => p.slice(0, 2)),
    );
    assert.equal(spatial.actual, targetCable.actual);
    assert.equal(spatial.slack, targetCable.slack);
    await routeEditor
      .getByText(/Estimasi sesuai data saat ini · (jalur 3D|tinggi ujung)/)
      .waitFor();
    console.log(
      'P0-05 CABLE 3D PASS (keyboard selection, explicit route save, basis, installed length and reserve)',
    );
    assert.equal(errors.length, 0, errors.join(';'));
    console.log(
      'P0-05 UI PLAN SCALE PASS (uniform, independent axes, image revision and 2D/3D registration)',
    );
  } finally {
    if (context) await context.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
