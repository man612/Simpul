import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { geometryRooms, roomAt, roomRectangle, roomArea, pos, inLayer } from '../src/domain/plan-geometry.js';
import { createPinOccupancy } from '../src/features/visual/scene/pin-occupancy.js';
import { dispose, isChild } from '../src/features/visual/scene/resources.js';

test('recorded room geometry takes precedence and only demo floors get legacy synthetic bounds', () => {
  const rooms = [
    { id: 'x-room-0', bounds: [2, 4, 8, 10] },
    { id: 'x-room-1' },
    { id: 'x-room-99' },
    { id: 'unknown' },
  ];
  const before = structuredClone(rooms);
  assert.deepEqual(geometryRooms({}, rooms), [rooms[0]]);
  assert.deepEqual(geometryRooms({ demoDataset: 'simpul-v1' }, rooms), [
    rooms[0], { ...rooms[1], bounds: [36, 3, 28, 35] },
  ]);
  assert.deepEqual(rooms, before);
  assert.equal(roomAt(geometryRooms({}, rooms), 2, 4).id, 'x-room-0');
  assert.equal(roomAt(geometryRooms({}, rooms), 11, 4), undefined);
});

test('legacy percentage rectangle and area respect non-square floor dimensions', () => {
  assert.deepEqual(roomRectangle({ x: 70, y: 60 }, 10, 20), [10, 20, 60, 40]);
  assert.equal(roomArea([10, 20, 60, 40], { width: 30, height: 10 }), 72);
  assert.equal(roomArea([10, 20, 60, 40], { width: 10, height: 30 }), 72);
  assert.equal(roomArea([0, 0, 100, 100], {}), 0); // legacy behavior, not measured area
  assert.equal(pos({ x: 0, y: 0 }), true);
  assert.equal(pos({ x: 0 }), false);
  assert.equal(inLayer({ system: 'lan' }, 'all'), true);
  assert.equal(inLayer({ system: 'lan' }, 'cctv'), false);
});

function comparePins(points) {
  const linear = [];
  const indexed = createPinOccupancy();
  let comparisons = 0;
  for (const { x, y, forced = false } of points) {
    const expected = linear.some(p => {
      comparisons++;
      return Math.hypot(p.x - x, p.y - y) < 42;
    });
    assert.equal(indexed.collides(x, y), expected, JSON.stringify({ x, y }));
    if (!expected || forced) {
      linear.push({ x, y });
      indexed.add(x, y);
    }
  }
  return { comparisons, indexed: indexed.checks, visible: linear.length };
}

test('pin occupancy preserves strict distance, negative cells and selected pin override', () => {
  comparePins([
    { x: -42, y: -42 }, { x: 0, y: -42 }, { x: -0.01, y: -42 },
    { x: 41.999, y: -42 }, { x: 42, y: -42 }, { x: 42, y: -42, forced: true },
    { x: 80, y: -10 }, { x: NaN, y: 0 }, { x: Infinity, y: 0 },
  ]);
});

test('indexed pin visibility matches legacy linear scan for deterministic dense and sparse points', t => {
  let seed = 982731;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const dense = Array.from({ length: 2500 }, (_, i) => ({
    x: random() * 1280 - 60, y: random() * 900 - 60, forced: i === 500,
  }));
  const sparse = Array.from({ length: 900 }, (_, i) => ({
    x: (i % 30) * 45, y: Math.floor(i / 30) * 45,
  }));
  const a = comparePins(dense), b = comparePins(sparse);
  assert.ok(a.indexed < a.comparisons);
  assert.ok(b.indexed < b.comparisons / 10);
  t.diagnostic('Dense candidate comparisons: ' + JSON.stringify(a));
  t.diagnostic('Sparse candidate comparisons: ' + JSON.stringify(b));
});

test('scene disposal deduplicates shared geometry, material and map references per traversal', () => {
  const root = new T.Group(), branch = new T.Group();
  const geometry = new T.BoxGeometry(), texture = new T.Texture();
  const material = new T.MeshBasicMaterial({ map: texture });
  const second = new T.MeshBasicMaterial({ map: texture });
  const counts = [0, 0, 0, 0];
  [geometry, material, second, texture].forEach((resource, i) =>
    resource.addEventListener('dispose', () => counts[i]++));
  const a = new T.Mesh(geometry, material);
  const b = new T.Mesh(geometry, [material, second]);
  root.add(a, branch); branch.add(b);
  assert.equal(isChild(b, root), true);
  assert.equal(isChild(a, branch), false);
  assert.equal(isChild(branch, branch), true);
  dispose(root);
  assert.deepEqual(counts, [1, 1, 1, 1]);
});
