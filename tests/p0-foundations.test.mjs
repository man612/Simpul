import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  floorFrame,
  planCoordinate,
  horizontalDistance,
  horizontalRoute,
  calibrateFloor,
  calibrateFloorAxes,
  scaleState,
} from '../src/domain/floor-frame.js';
import { routeLength, coverage } from '../src/domain/geometry.js';
import {
  centeredMeters,
  containedSize,
  solveAxisDimensions,
} from '../src/domain/floor-coordinates.js';
import { assertEditorBase } from '../src/features/records/editor-draft.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' != ' + b);
test('floor projection has physical aspect ratio in portrait and landscape and round-trips legacy points', () => {
  for (const [width, height] of [
    [30, 10],
    [10, 30],
    [5, 5],
  ]) {
    const frame = floorFrame({ width, height });
    near(frame.w / frame.h, width / height);
    near(frame.sx / frame.sy, width / height);
    for (const [x, y] of [
      [0, 0],
      [100, 100],
      [27.9, 63.1],
    ]) {
      const actual = planCoordinate(x * frame.sx, y * frame.sy, frame);
      near(actual[0], x);
      near(actual[1], y);
    }
    assert.equal(planCoordinate(-1, 0, frame), null);
    assert.equal(planCoordinate(frame.w + 1, 0, frame), null);
  }
  assert.equal(floorFrame({ width: 0, height: 30 }).known, false);
  assert.equal(scaleState({}), 'unknown');
});
test('single-distance calibration retains existing aspect and normalized values, records provenance and rejects invalid inputs', () => {
  const floor = {
    id: 'f',
    kind: 'floor',
    name: 'F',
    width: 30,
    height: 10,
    background: 'opaque',
    walls: [{ a: [10, 20], b: [20, 30] }],
    unknown: { keep: true },
  };
  const prior = structuredClone(floor),
    a = [10, 25],
    b = [40, 25];
  const next = calibrateFloor(floor, a, b, 18);
  near(next.width, 60);
  near(next.height, 20);
  near(horizontalDistance([a, b], next), 18);
  assert.deepEqual(floor, prior);
  assert.deepEqual(next.walls, floor.walls);
  assert.deepEqual(next.unknown, floor.unknown);
  assert.equal(next.background, floor.background);
  assert.equal(scaleState(next), 'reference');
  assert.equal(scaleState({ ...next, width: 61 }), 'unverified');
  for (const [aa, bb, dist] of [
    [a, a, 18],
    [a, [110, 0], 18],
    [a, b, 0],
    [a, b, ''],
    [a, b, Infinity],
  ])
    assert.equal(calibrateFloor(floor, aa, bb, dist), null);
});
test('horizontal and 3D estimates preserve route corners and reject missing or invalid measurements', () => {
  const floor = { width: 30, height: 10 },
    a = { x: 0, y: 0, height: 0 },
    b = { x: 100, y: 100, height: 0 };
  const route = [[100, 0]];
  near(horizontalDistance([[0, 0], ...route, [100, 100]], floor), 40);
  near(routeLength({ route }, a, b, floor), 40);
  const c = { route, route3d: [[0, 100, 2]] };
  assert.deepEqual(horizontalRoute(c), [[0, 100]]);
  near(routeLength(c, a, b, floor), Math.hypot(10, 2) + Math.hypot(30, 2));
  assert.equal(
    horizontalDistance(
      [
        [0, 0],
        [101, 50],
      ],
      floor,
    ),
    null,
  );
  assert.equal(
    horizontalDistance(
      [
        [0, 0],
        [1, 2],
      ],
      {},
    ),
    null,
  );
  assert.equal(routeLength({ route3d: [[101, 0, 0]] }, a, b, floor), null);
  assert.deepEqual(
    coverage({ role: 'Kamera', heading: 90, fov: 60, coverageDistance: 3 }, floor),
    [],
  );
});
test('editor and floor calibration save must use exact original record and never resurrect a deleted record', () => {
  const base = { id: 'a', kind: 'note', name: 'Original', opaque: { b: 2, a: 1 } },
    changed = { ...base, name: 'Edited' };
  assert.doesNotThrow(() =>
    assertEditorBase([{ ...base, opaque: { a: 1, b: 2 } }], changed, { base, existing: true }),
  );
  for (const data of [[], [{ ...base, name: 'Remote' }]])
    assert.throws(() => assertEditorBase(data, changed, { base, existing: true }), {
      code: 'stale-editor',
    });
  assert.doesNotThrow(() => assertEditorBase([], changed, { base, existing: false }));
  assert.throws(() => assertEditorBase([base], changed, { base, existing: false }), {
    code: 'stale-editor',
  });
  assert.throws(
    () => assertEditorBase([base], { ...changed, id: 'other' }, { base, existing: false }),
    { code: 'stale-editor' },
  );
});

test('independent distances solve rectangular axes without changing any normalized record', () => {
  const floor = { kind: 'floor', id: 'f', width: 6, height: 7, walls: [{ a: [0, 0] }] };
  const before = structuredClone(floor);
  const first = { a: [0, 0], b: [100, 0], distanceM: '30' };
  const second = { a: [0, 0], b: [50, 50], distanceM: Math.hypot(15, 5) };
  const result = calibrateFloorAxes(floor, first, second);
  near(result.width, 30);
  near(result.height, 10);
  near(horizontalDistance([second.a, second.b], result), second.distanceM);
  assert.equal(scaleState(result), 'axis-reference');
  assert.equal(scaleState({ ...result, height: 11 }), 'unverified');
  assert.deepEqual(floor, before);
  assert.deepEqual(result.walls, floor.walls);
  assert.notEqual(result.planScale.first.a, first.a);
  assert.equal(
    scaleState({ ...result, planScale: { ...result.planScale, second: first } }),
    'unverified',
  );
  assert.deepEqual(
    solveAxisDimensions(
      { a: [0, 0], b: [100, 0], distanceM: 10 },
      { a: [0, 0], b: [0, 100], distanceM: 30 },
    ),
    { width: 10, height: 30 },
  );
});

test('ambiguous directions, contradictory lengths and malformed points fail closed', () => {
  const first = { a: [0, 0], b: [100, 100], distanceM: 30 };
  for (const second of [
    { a: [0, 100], b: [100, 0], distanceM: 30 },
    { a: [0, 0], b: [100, 99.9], distanceM: 30 },
    { a: [0, 0], b: [100, 0], distanceM: 40 },
    { a: [0, 0], b: [0, 0.1], distanceM: 1 },
    { a: [true, 0], b: [100, 0], distanceM: 1 },
    { a: Array(2), b: [100, 0], distanceM: 1 },
    { a: [0, 0], b: [100, 0], distanceM: true },
  ])
    assert.equal(solveAxisDimensions(first, second), null);
  assert.equal(floorFrame({ width: true, height: 10 }).known, false);
});

test('2D and centered scene distances agree, image containment keeps its original ratio', () => {
  for (const [width, height] of [
    [30, 10],
    [10, 30],
  ]) {
    const a = [12, 45];
    const b = [67, 81];
    const [ax, az] = centeredMeters(...a, width, height);
    const [bx, bz] = centeredMeters(...b, width, height);
    near(Math.hypot(bx - ax, bz - az), horizontalDistance([a, b], { width, height }));
  }
  assert.deepEqual(centeredMeters(0, 100, 30, 10), [-15, 5]);
  assert.deepEqual(containedSize(30, 10, 100, 100), [10, 10]);
  assert.deepEqual(containedSize(10, 30, 200, 100), [10, 5]);
  assert.equal(containedSize(10, 30, 0, 100), null);
  assert.equal(
    routeLength(
      {},
      { x: 0, y: 0, floorId: 'a' },
      { x: 100, y: 100, floorId: 'b' },
      { id: 'a', width: 30, height: 10 },
    ),
    null,
  );
});
