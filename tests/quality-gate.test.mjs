import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ESLint } from 'eslint';

test('quality gate rejects missing variables and JSX components before runtime', async () => {
  const eslint = new ESLint();
  const [result] = await eslint.lintText(
    'export function Viewer(){ return <MissingComponent color={hue("lan")} />; }',
    { filePath: 'src/features/quality-fixture.jsx' },
  );
  assert.deepEqual(result.messages.map((m) => m.ruleId).sort(), ['no-undef', 'no-undef']);
  const [clean] = await eslint.lintText(
    'const Pin = () => null; const hue = () => "blue"; export function Viewer(){return <Pin color={hue("lan")} />;}',
    { filePath: 'src/features/quality-fixture.jsx' },
  );
  assert.equal(clean.errorCount, 0);
});

test('server cannot accidentally rely on browser-only globals', async () => {
  const eslint = new ESLint();
  const [server] = await eslint.lintText('export const a = document.title;', {
    filePath: 'server/quality-fixture.mjs',
  });
  assert.equal(server.messages[0]?.ruleId, 'no-undef');
  const [browser] = await eslint.lintText('export const a = document.title;', {
    filePath: 'src/quality-fixture.js',
  });
  assert.equal(browser.errorCount, 0);
});

test('reviewed scene modules reject unused bindings without applying that rule to all legacy modules', async () => {
  const eslint = new ESLint();
  const code = 'const unused = 1; export const visible = 2;';
  const [reviewed] = await eslint.lintText(code, {
    filePath: 'src/features/visual/scene/camera-controller.js',
  });
  assert.equal(reviewed.messages[0]?.ruleId, 'no-unused-vars');
  const [legacy] = await eslint.lintText(code, { filePath: 'src/quality-fixture.js' });
  assert.equal(legacy.errorCount, 0);
});
