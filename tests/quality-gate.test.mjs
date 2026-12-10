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
