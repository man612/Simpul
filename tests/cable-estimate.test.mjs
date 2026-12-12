import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  captureCableEstimate,
  cableEstimateState,
  cableEstimateNotice,
  cableEstimateSummary,
  routeEditorPoints,
} from '../src/domain/cable-estimate.js';

const floor = { id: 'f', kind: 'floor', width: 30, height: 20 };
const a = { id: 'a', kind: 'device', floorId: 'f', x: 0, y: 0, height: 0 };
const b = { id: 'b', kind: 'device', floorId: 'f', x: 100, y: 0, height: 4 };
const cable = {
  id: 'c',
  kind: 'cable',
  from: 'a',
  to: 'b',
  route: [],
  estimate: 9,
  actual: 31,
  slack: 2,
};
const capture = (c = cable, aa = a, bb = b, f = floor, method = 'horizontal') =>
  captureCableEstimate(c, aa, bb, f, method);

test('horizontal estimate preserves actual and reserve, records inputs and detects every relevant change', () => {
  const saved = capture();
  assert.equal(saved.estimate, 30);
  assert.equal(saved.actual, 31);
  assert.equal(saved.slack, 2);
  assert.equal(cable.estimate, 9);
  assert.equal(cableEstimateState(saved, a, b, floor), 'current');
  assert.equal(cableEstimateState(saved, a, b, { ...floor, width: 60 }), 'review');
  assert.equal(cableEstimateState(saved, { ...a, x: 1 }, b, floor), 'review');
  assert.equal(cableEstimateState({ ...saved, route: [[50, 0]] }, a, b, floor), 'review');
  assert.equal(cableEstimateState({ ...saved, estimate: 29 }, a, b, floor), 'review');
  assert.equal(cableEstimateState({ ...saved, from: 'x' }, a, b, floor), 'review');
  assert.equal(cableEstimateState(saved, { ...a, floorId: 'other' }, b, floor), 'review');
  assert.equal(
    cableEstimateState(saved, { ...a, height: 2 }, b, { ...floor, background: 'new' }),
    'current',
  );
  assert.equal(capture(saved, a, b, { ...floor, width: 60 }).estimate, 60);
});

test('3D estimate includes heights, distinguishes assumed zero, and rejects horizontal overwrite', () => {
  const c = { ...cable, route3d: [[50, 0, 4]] };
  const saved = capture(c, a, b, floor, 'route-3d');
  assert.equal(saved.estimate, Math.round((Math.hypot(15, 4) + 15) * 100) / 100);
  assert.equal(cableEstimateState(saved, a, b, floor), 'current');
  assert.equal(cableEstimateState(saved, a, { ...b, height: 3 }, floor), 'review');
  assert.equal(capture(c), null);
  const unknown = { ...a, height: undefined };
  const assumed = capture(c, unknown, b, floor, 'route-3d');
  assert.equal(cableEstimateState(assumed, a, b, floor), 'review');
  assert.match(cableEstimateNotice(assumed, unknown, b, floor), /diasumsikan 0 m/);
  assert.equal(capture({ ...c, route3d: [[50, 0, '']] }, a, b, floor, 'route-3d'), null);
});

test('missing, malformed and cross-floor data fail closed without fabricating evidence', () => {
  for (const invalid of [null, {}, { ...floor, width: '' }])
    assert.equal(capture(cable, a, b, invalid), null);
  assert.equal(capture(cable, { ...a, floorId: undefined }), null);
  assert.equal(capture({ ...cable, route: Array(1) }), null);
  assert.equal(capture({ ...cable, route: [[true, 0]] }), null);
  assert.equal(capture({ ...cable, route: [[0, 0, 0]] }), null);
  assert.equal(cableEstimateState(cable, a, b, floor), 'unbound');
  for (const estimate of [null, '', false, -1, NaN])
    assert.equal(cableEstimateState({ ...cable, estimate }, a, b, floor), 'unknown');
  assert.equal(
    cableEstimateState({ ...capture(), estimateBasis: { version: 99 } }, a, b, floor),
    'review',
  );
});

test('summary separates valid, stale, unbound and missing estimates without altering records', () => {
  const current = capture();
  const list = [current, { ...current, estimate: 29 }, cable, { ...cable, estimate: '' }];
  const by = new Map([a, b, floor].map((r) => [r.id, r]));
  const snapshot = structuredClone(list);
  assert.deepEqual(
    cableEstimateSummary(list, (id) => by.get(id)),
    { current: 1, review: 1, unbound: 1, unknown: 1 },
  );
  assert.deepEqual(list, snapshot);
});

test('3D draft loading preserves coordinates and rejects malformed stored route shapes', () => {
  assert.deepEqual(routeEditorPoints({ route: [[1, 2]] }), [[1, 2, 0]]);
  assert.deepEqual(routeEditorPoints({}), []);
  const original = { route: [[1, 2]], route3d: [[3, 4, 5]] };
  const draft = routeEditorPoints(original);
  draft[0][2] = 9;
  assert.deepEqual(original.route3d, [[3, 4, 5]]);
  for (const route of [false, 'bad', [null], [[1]], Array(1)]) {
    assert.equal(routeEditorPoints({ route }), null);
  }
  for (const route3d of [false, 'bad', [null], [[1, 2]], Array(1)]) {
    assert.equal(routeEditorPoints({ route: [[1, 2]], route3d }), null);
  }
  assert.deepEqual(routeEditorPoints({ route3d: [], route: [[1, 2]] }), []);
});
