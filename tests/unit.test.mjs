import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { browserRegressions, browserRegressionPath, manualBrowserScripts, browserScriptPath, browserScriptFixture } from './browser-regressions.mjs';
import { catalog } from '../src/equipment-catalog.js';
import { access, readdir } from 'node:fs/promises';
import { mergeRecords, resolveRecord } from '../src/sync-merge.js';
import { fixture, describeFixture } from './fixtures.mjs';

test('64 distinct catalog keys map to 64 local WebP files', async () => {
  const dir = new URL('../public/equipment/', import.meta.url);
  const files = (await readdir(dir)).filter(file => file.endsWith('.webp')).sort();
  assert.equal(catalog.length, 64);
  assert.deepEqual(catalog.map(key => key + '.webp').sort(), files);
  await Promise.all(files.map(file => access(new URL(file, dir))));
});

test('synthetic workspace fixture is deterministic, unique and returned as an independent copy', () => {
  const data = fixture('large');
  assert.equal(data.length, 6170);
  assert.equal(new Set(data.map(record => record.id)).size, data.length);
  assert.equal(describeFixture('large', data).sha256, describeFixture('large', fixture('large')).sha256);
  data[0].name = 'Changed in test';
  assert.notEqual(fixture()[0].name, data[0].name);
  assert.throws(() => fixture('custom.json'), /Unknown synthetic fixture/);
});

const note = { id: 'qa-note', kind: 'note', name: 'QA', notes: 'base', legacy: { untouched: true } };

test('three-way merge keeps disjoint client/server fields and unknown metadata', () => {
  const result = mergeRecords([note], [{ ...note, notes: 'local' }], [{ ...note, name: 'Remote' }]);
  assert.deepEqual(result, { data: [{ ...note, notes: 'local', name: 'Remote' }], conflicts: [] });
});

test('overlapping changes require a choice and retain disjoint changes after resolution', () => {
  const result = mergeRecords([note], [{ ...note, notes: 'local' }], [{ ...note, name: 'Remote', notes: 'remote' }]);
  assert.deepEqual(result.conflicts.map(conflict => conflict.fields), [{ notes: { local: 'local', remote: 'remote' } }]);
  assert.deepEqual(resolveRecord(result.data, result.conflicts[0], 'remote'), [{ ...note, name: 'Remote', notes: 'remote' }]);
});

test('delete/edit and divergent legacy snapshots surface conflicts', () => {
  const edit = { ...note, notes: 'remote' };
  const deleted = mergeRecords([note], [], [edit]);
  assert.equal(deleted.conflicts.length, 1);
  assert.deepEqual(resolveRecord(deleted.data, deleted.conflicts[0], 'remote'), [edit]);
  assert.equal(mergeRecords(null, [note], [edit]).conflicts.length, 1);
});

test('legacy scripts refuse standalone or external targets before a browser or API request', () => {
  const script = browserRegressionPath('refined-ui-test.cjs');
  for (const origin of ['', 'https://example.invalid', 'http://127.0.0.1:4290/path']) {
    const result = spawnSync(process.execPath, [script], {
      env: { ...process.env, SIMPUL_TEST_ORIGIN: origin, SIMPUL_TEST_TOKEN: 'test' },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /harness-owned test server is required/);
  }
});


test('registered browser regressions exist and use the isolated runner helper', async () => {
  assert.equal(new Set(browserRegressions).size, browserRegressions.length);
  await Promise.all(browserRegressions.map(name => access(browserRegressionPath(name))));
  assert.throws(() => browserRegressionPath('../seed-demo.mjs'), /Unknown browser regression/);
});


test('manual browser scripts have explicit safe names and preserve fixture selection', async () => {
  const names = [...browserRegressions, ...manualBrowserScripts];
  assert.equal(new Set(names).size, names.length);
  assert.equal(manualBrowserScripts.length, 21);
  await Promise.all(names.map(name => access(browserScriptPath(name))));
  assert.deepEqual((await readdir(new URL('./manual/', import.meta.url))).sort(), [...manualBrowserScripts].sort());
  assert.equal(browserScriptFixture('smoke-test.cjs'), 'empty');
  assert.equal(browserScriptFixture('ifc-test.cjs'), 'demo');
  for (const name of ['../seed-demo.mjs', 'align-motion.cjs', 'perf-audit.cjs', 'unregistered-test.cjs']) {
    assert.throws(() => browserScriptPath(name), /Unknown browser script/);
  }
});

test('every relocated manual browser script refuses an untrusted origin', () => {
  for (const name of manualBrowserScripts) {
    const result = spawnSync(process.execPath, [browserScriptPath(name)], {
      env: { ...process.env, SIMPUL_TEST_ORIGIN: 'https://example.invalid', SIMPUL_TEST_TOKEN: 'test' },
      encoding: 'utf8',
      timeout: 15000,
    });
    assert.equal(result.status, 1, name);
    assert.match(result.stderr, /harness-owned test server is required/, name);
  }
});
