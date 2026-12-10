import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import postcss from 'postcss';

const entry = new URL('../src/style.css', import.meta.url);
const order = [
  '01-base-and-controls.css', '02-motion.css', '03-native-surfaces.css',
  '04-visual-workspace.css', '05-equipment.css', '06-adaptive-input.css',
  '07-document-scroll.css', '08-scene-viewer.css', '09-micro-motion.css',
  '10-scene-compact.css',
];

test('legacy CSS entry retains explicit section order and complete top-level rules', async () => {
  const root = postcss.parse(await readFile(entry, 'utf8'));
  const imports = root.nodes.filter(n => n.type !== 'comment');
  assert.deepEqual(imports.map(n => [n.type, n.name, n.params]),
    order.map(name => ['atrule', 'import', '"./styles/' + name + '"']));
  const directives = [];
  for (const name of order) {
    const css = await readFile(new URL('./styles/' + name, entry), 'utf8');
    const part = postcss.parse(css, { from: name });
    part.walkAtRules('tailwind', node => directives.push(node.params));
    part.walkAtRules('import', () => assert.fail('Nested import changes explicit cascade order: ' + name));
  }
  assert.deepEqual(directives, ['base', 'components', 'utilities']);
});

test('bootstrap preserves font, Langkah, base and refinement stylesheet order', async () => {
  const main = await readFile(new URL('../src/main.jsx', import.meta.url), 'utf8');
  const css = [...main.matchAll(/^import "([^"]+\.css)";$/gm)].map(m => m[1]);
  assert.deepEqual(css, [
    '@fontsource/poppins/400.css', '@fontsource/poppins/500.css',
    '@fontsource/poppins/600.css', '@fontsource/geist-sans/500.css',
    './mobile/mobile.css', './style.css', './ui-refinement.css',
    './context-ui.css', './industrial-soft.css', './responsive-forms.css',
  ]);
});

const mobileEntry = new URL('../src/mobile/mobile.css', import.meta.url);
const mobileOrder = ["01-tokens.css","02-sheet-motion.css","03-mascot.css","04-controls-and-transitions.css","05-layout-and-scroll.css","06-sheets-and-shared.css"];
test('mobile CSS preserves explicit cascade order and complete top-level rules', async () => {
  const root = postcss.parse(await readFile(mobileEntry, 'utf8'));
  assert.deepEqual(root.nodes.filter(n => n.type !== 'comment').map(n => [n.type,n.name,n.params]),
    mobileOrder.map(name => ['atrule','import','"./styles/' + name + '"']));
  for (const name of mobileOrder) {
    const part = postcss.parse(await readFile(new URL('./styles/' + name, mobileEntry), 'utf8'), { from: name });
    assert.ok(part.nodes.length > 0, name);
    part.walkAtRules('import', () => assert.fail('Nested mobile import: ' + name));
  }
});
