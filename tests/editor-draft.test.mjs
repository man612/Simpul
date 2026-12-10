import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sameRecord } from '../src/features/records/editor-draft.js';

test('editor dirty comparison preserves existing shallow and nested JSON semantics', () => {
  const record = { id: 'r', name: 'A', attachments: [{ name: 'one' }], extra: null };
  assert.equal(sameRecord(record, record), true);
  assert.equal(sameRecord(record, structuredClone(record)), true);
  assert.equal(sameRecord(record, { ...record, name: 'B' }), false);
  assert.equal(sameRecord(record, { ...record, attachments: [{ name: 'two' }] }), false);
  assert.equal(sameRecord(record, { ...record, extra: undefined }), false);
  assert.equal(sameRecord({ a: { x: 1, y: 2 } }, { a: { y: 2, x: 1 } }), false);
  assert.equal(sameRecord({ a: 1 }, { a: 1, b: undefined }), true);
});
