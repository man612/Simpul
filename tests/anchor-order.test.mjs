import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAnchorOrder } from '../src/features/visual/scene/anchor-order.js';

test('pin order preserves legacy priority and reuses sorting during camera frames', () => {
  const order = createAnchorOrder();
  const anchors = Array.from({ length: 1000 }, (_, i) => ({
    id: String(1000 - i),
    warning: i % 3 === 0,
  }));
  const original = anchors.slice();
  const oracle = (selected) =>
    anchors
      .slice()
      .sort(
        (a, b) =>
          Number(b.id === selected) - Number(a.id === selected) ||
          Number(b.warning) - Number(a.warning) ||
          a.id.localeCompare(b.id),
      );
  const first = order.get(anchors, '17');
  assert.deepEqual(first, oracle('17'));
  for (let frame = 0; frame < 120; frame++) {
    assert.equal(order.get(anchors, '17'), first);
  }
  assert.equal(order.sorts, 1);
  assert.deepEqual(anchors, original);
  assert.deepEqual(order.get(anchors, '18'), oracle('18'));
  assert.equal(order.sorts, 2);
  const replacement = anchors.slice();
  assert.notEqual(order.get(replacement, '18'), first);
  assert.equal(order.sorts, 3);
  replacement.push({ id: 'new', warning: true });
  assert.equal(order.get(replacement, '18').length, 1001);
  assert.equal(order.sorts, 4);
  order.clear();
  assert.deepEqual(order.get(anchors, '17'), oracle('17'));
  assert.equal(order.sorts, 5);
});
