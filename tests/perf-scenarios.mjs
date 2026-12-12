import assert from 'node:assert/strict';
import { setTimeout } from 'node:timers/promises';
import { cameraName, listQuery, projectName } from './fixtures.mjs';

const center = (box, x = 0.5, y = 0.5) => [box.x + box.width * x, box.y + box.height * y];
const transformY = locator => locator.evaluate(el => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42);
const settleAnimations = locator => locator.evaluate(el =>
  Promise.all(el.getAnimations().map(animation => animation.finished.catch(() => {}))));

async function drag(page, x, y, dx, dy, steps = 8) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  try {
    await page.mouse.move(x + dx, y + dy, { steps });
  } finally {
    await page.mouse.up();
  }
}

async function zoomWheel(page, x, y) {
  await page.mouse.move(x, y);
  await page.keyboard.down('Control');
  try {
    await page.mouse.wheel(0, -150);
  } finally {
    await page.keyboard.up('Control');
  }
}

export async function browserScenarios(page, origin, sample, webgl) {
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
  const dock = name => button(name, page.locator('nav.dock'));
  const dialog = name => page.getByRole('dialog', { name, exact: true });
  const title = page.locator('.ctx-resume');
  await sample('home-cold', async () => {
    assert.equal((await page.goto(origin, { waitUntil: 'domcontentloaded' })).status(), 200);
    await title.waitFor();
  }, { navigation: true });
  await sample('home-warm-reload', async () => {
    assert.equal((await page.reload({ waitUntil: 'domcontentloaded' })).status(), 200);
    await title.waitFor();
  }, { navigation: true });

  const editor = dialog('Sunting data');
  await sample('editor-open', async () => {
    await button('Catat titik').click();
    await editor.getByLabel('Nama / kode').waitFor();
  });
  const name = editor.getByLabel('Nama / kode');
  await name.fill('QA draft');
  await sample('nested-select-open', async () => {
    await button('Proyek', editor).click();
    await dialog('Proyek').getByRole('option').first().waitFor();
  });
  await sample('nested-select-escape', async () => {
    await page.keyboard.press('Escape');
    await dialog('Proyek').waitFor({ state: 'hidden' });
    assert.equal(await name.inputValue(), 'QA draft');
  });
  await page.keyboard.press('Escape');
  await button('Buang', dialog('Buang perubahan')).click();
  await editor.waitFor({ state: 'hidden' });

  await sample('large-list-open', async () => {
    await button('Cari').click();
    await page.locator('.record-page > .record').nth(23).waitFor();
    assert.equal(await page.locator('.record-page > .record').count(), 24);
  });
  await sample('large-list-next-page', async () => {
    await page.getByRole('button', { name: /Tampilkan 24 lagi/ }).click();
    await page.locator('.record-page > .record').nth(47).waitFor();
    assert.equal(await page.locator('.record-page > .record').count(), 48);
  });
  await sample('large-list-search', async () => {
    await page.getByRole('textbox', { name: 'Cari data' }).fill(listQuery);
    await page.locator('.record-page > .record').filter({ hasText: listQuery }).waitFor();
    assert.equal(await page.locator('.record-page > .record').count(), 1);
  });
  await button('Tambah data').click();
  const sheet = dialog('Tambah data');
  await settleAnimations(sheet);
  const grip = sheet.locator('[data-sheet-grab]');
  const [gripX, gripY] = center(await grip.boundingBox());
  await sample('sheet-drag-short', async () => {
    await page.mouse.move(gripX, gripY);
    await page.mouse.down();
    try {
      await page.mouse.move(gripX, gripY + 25, { steps: 6 });
      await page.waitForFunction(() => {
        const sheet = document.querySelector('[data-m-sheet="open"]');
        return sheet && new DOMMatrixReadOnly(getComputedStyle(sheet).transform).m42 > 12;
      });
      await setTimeout(100); // pause before release to exercise the short, low-velocity path
    } finally {
      await page.mouse.up();
    }
    await settleAnimations(sheet);
    assert.ok(await sheet.isVisible());
    assert.ok(Math.abs(await transformY(sheet)) < 2);
  });
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden' });

  const project = page.locator('.ctx-project-card').filter({ hasText: projectName });
  await sample('projects-navigation', async () => {
    await dock('Proyek').click();
    await project.waitFor();
  });
  const openVisual = button('Buka ruang kerja visual');
  await sample('project-open', async () => {
    await project.click();
    await openVisual.waitFor();
  });
  const canvas2d = page.locator('.v-viewport');
  await sample('plan-open', async () => {
    await openVisual.click();
    await canvas2d.waitFor();
    await page.getByRole('button', { name: cameraName, exact: true }).waitFor();
  });
  await canvas2d.scrollIntoViewIfNeeded();
  const [x, y] = center(await canvas2d.boundingBox(), 0.45, 0.45);
  const world = page.locator('.v-world');
  const styleBeforePan = await world.getAttribute('style');
  await sample('plan-pan', async () => {
    await drag(page, x, y, 45, 30);
    await page.waitForFunction(before => document.querySelector('.v-world').getAttribute('style') !== before, styleBeforePan);
  });
  const scaleBefore = await world.evaluate(el => new DOMMatrixReadOnly(getComputedStyle(el).transform).a);
  await sample('plan-zoom', async () => {
    await zoomWheel(page, x, y);
    await page.waitForFunction(before => new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.v-world')).transform).a > before, scaleBefore);
  });
  await button('Reset tampilan').click();

  if (webgl) {
    const host = page.locator('.scene-canvas');
    const scene = page.locator('.scene-canvas canvas');
    const sceneStats = () => host.evaluate(el => ({
      sceneBuilds: Number(el.dataset.sceneBuilds),
      drawCalls: Number(el.dataset.drawCalls),
      triangles: Number(el.dataset.triangles),
      pins: el.querySelectorAll('.scene-pin').length,
      pinCollisionChecks: Number(el.dataset.pinCollisionChecks),
      pinOrderSorts: Number(el.dataset.pinOrderSorts),
      pinProjections: Number(el.dataset.pinProjections),
      geometryCount: Number(el.dataset.geometryCount),
      textureCount: Number(el.dataset.textureCount),
      equipmentTemplates: Number(el.dataset.equipmentTemplates),
    }));
    await sample('scene-open', async () => {
      await button('Model 3D').click();
      await page.locator('.scene-canvas[data-draw-calls]:not([data-draw-calls="0"])').waitFor();
      return sceneStats();
    });
    const initialStats = await sceneStats();
    const initialBuilds = initialStats.sceneBuilds;
    assert.ok(initialStats.pinOrderSorts >= 1);
    await scene.scrollIntoViewIfNeeded();
    const pin = page.locator('.scene-pin[data-shown=yes]').first();
    const pinLabel = await pin.getAttribute('aria-label');
    const [sx, sy] = center(await scene.boundingBox(), 0.20, 0.65);
    const before = await pin.getAttribute('style');
    await sample('scene-orbit', async () => {
      await drag(page, sx, sy, 52, 26);
      await page.waitForFunction(({ label, style }) =>
        [...document.querySelectorAll('.scene-pin')].some(el => el.getAttribute('aria-label') === label && el.getAttribute('style') !== style),
      { label: pinLabel, style: before });
      return sceneStats();
    });
    assert.equal((await sceneStats()).sceneBuilds, initialBuilds, 'Camera/selection must not rebuild scene geometry');
    assert.equal((await sceneStats()).pinOrderSorts, initialStats.pinOrderSorts, 'Orbit must not sort pins again');
    const zoomBefore = Number(await host.getAttribute('data-zoom'));
    await sample('scene-zoom', async () => {
      await zoomWheel(page, sx, sy);
      await page.waitForFunction(before => Number(document.querySelector('.scene-canvas')?.dataset.zoom) > before, zoomBefore);
      return sceneStats();
    });
    assert.equal((await sceneStats()).sceneBuilds, initialBuilds, 'Camera/selection must not rebuild scene geometry');
    assert.equal((await sceneStats()).pinOrderSorts, initialStats.pinOrderSorts, 'Zoom must not sort pins again');
    const select = button('Pilih perangkat 3D');
    await select.click();
    const picker = dialog('Pilih perangkat 3D');
    await sample('scene-select', async () => {
      await picker.getByRole('option', { name: new RegExp(cameraName) }).click();
      await page.locator('.scene-object-card').getByText(cameraName, { exact: true }).waitFor();
      return sceneStats();
    });
    assert.equal((await sceneStats()).sceneBuilds, initialBuilds, 'Camera/selection must not rebuild scene geometry');
  } else {
    await button('Model 3D').click();
    await page.getByText('3D tidak tersedia di perangkat ini', { exact: true }).waitFor();
  }

  // The last action mutates the workspace. The runner restores the fixture after closing the context.
  await dock('Beranda').click();
  await button('Catat titik').click();
  await name.fill('QA perf sync');
  await sample('workspace-save-sync', async () => {
    const replyPromise = page.waitForResponse(
      response => response.url() === origin + '/api/workspace' && response.request().method() === 'PUT',
    );
    await button('Simpan data', editor).click();
    const reply = await replyPromise;
    assert.equal(reply.status(), 200);
    const saved = await reply.json();
    assert.ok(saved.data.some(record => record.name === 'QA perf sync'));
    return { recordsWritten: saved.data.length, requestBytes: reply.request().postDataBuffer().length };
  });
}
