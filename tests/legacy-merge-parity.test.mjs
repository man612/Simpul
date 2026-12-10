import assert from 'node:assert/strict';
import { test } from 'node:test';
import { equal, mergeRecords } from '../src/sync-merge.js';
import { fixture } from './fixtures.mjs';

// Independent oracle from the pre-wave JSON-compatible comparison contract.
const canonical = (v) =>
  v === undefined
    ? 'undefined'
    : v === null || typeof v !== 'object'
      ? JSON.stringify(v)
      : Array.isArray(v)
        ? '[' + v.map(canonical).join(',') + ']'
        : '{' +
          Object.keys(v)
            .sort()
            .map((k) => JSON.stringify(k) + ':' + canonical(v[k]))
            .join(',') +
          '}';
test('structural equality preserves canonical JSON comparison, missing fields and order semantics', () => {
  const values = [
    undefined,
    null,
    false,
    true,
    0,
    -0,
    1,
    NaN,
    Infinity,
    'undefined',
    '',
    'a"b',
    [],
    [undefined],
    [null],
    [0, 1],
    [1, 0],
    Array(1),
    Array(2),
    {},
    { a: undefined },
    { a: null },
    { a: 1, b: 2 },
    { b: 2, a: 1 },
    { nested: [{ b: 0, a: false }, null] },
    { nested: [{ a: false, b: 0 }, null] },
    JSON.parse('{"__proto__":{"a":1},"constructor":0}'),
    { attachments: [{ url: 'data:image/png;base64,AQID' }] },
  ];
  for (const a of values)
    for (const b of values)
      assert.equal(equal(a, b), canonical(a) === canonical(b), 'canonical parity');
  const rows = fixture('large');
  for (const row of rows) {
    const reordered = Object.fromEntries(Object.entries(row).reverse());
    assert.equal(equal(row, reordered), true);
    assert.equal(equal(row, { ...row, name: row.name + ' updated' }), false);
  }
  assert.equal(equal(rows, structuredClone(rows)), true);
  assert.equal(equal(rows, rows.slice().reverse()), false);
});
test('large merge retains unknown fields, competing changes, deletions and exact remote-first order', () => {
  const base = fixture('large'),
    local = structuredClone(base),
    remote = structuredClone(base);
  local[0].name = 'local';
  remote[0].notes = 'remote notes';
  local[1].name = 'local conflict';
  remote[1].name = 'remote conflict';
  local.splice(2, 1);
  remote[2].notes = 'remote edit';
  remote[3].opaque = { unknown: [0, false, null] };
  const result = mergeRecords(base, local, remote);
  assert.equal(result.conflicts.length, 2);
  assert.equal(result.data[0].name, 'local');
  assert.equal(result.data[0].notes, 'remote notes');
  assert.deepEqual(result.conflicts[0].fields.name, {
    local: 'local conflict',
    remote: 'remote conflict',
  });
  assert.equal(result.conflicts[1].id, base[2].id);
  assert.deepEqual(result.data.find((r) => r.id === base[3].id).opaque, {
    unknown: [0, false, null],
  });
  assert.deepEqual(
    result.data.map((r) => r.id),
    remote.filter((r) => r.id !== base[2].id).map((r) => r.id),
  );
});
