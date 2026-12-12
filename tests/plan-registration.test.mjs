import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createPlanRegistration,
  registeredImageGeometry,
  resolvePlanRegistration,
  solvePlanRegistration,
} from '../src/domain/plan-registration.js';

const floor = {
  kind: 'floor',
  id: 'f',
  width: 30,
  height: 20,
  background: 'data:image/png;base64,YQ==',
};
const image = { width: 1000, height: 500, revision: 'sha256:' + 'a'.repeat(64) };
const pairs = [
  { image: [0, 0], floor: [50, 10] },
  { image: [100, 0], floor: [50, 60] },
  { image: [0, 100], floor: [100 / 3, 10] },
];
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

function nearArray(a, b) {
  assert.equal(a.length, b.length);
  a.forEach((value, i) => near(value, b[i]));
}

test('two pairs solve rotation, translation and uniform scale; third independently checks', () => {
  const solved = solvePlanRegistration(floor, image, pairs, 0.01);
  nearArray(solved.matrix, [0, 0.01, -0.01, 0, 15, 2]);
  near(solved.metersPerPixel, 0.01);
  near(solved.residualM, 0);
  const noisy = structuredClone(pairs);
  noisy[2].floor[1] += 0.1;
  assert.equal(solvePlanRegistration(floor, image, noisy, 0.01), null);
  const accepted = solvePlanRegistration(floor, image, noisy, 0.03);
  nearArray(accepted.matrix, solved.matrix);
  near(accepted.residualM, 0.02);
});

test('degenerate, reflected, contradictory or malformed control pairs fail closed', () => {
  const invalid = [
    [pairs[0], pairs[0], pairs[2]],
    [pairs[0], pairs[1], { image: [50, 0], floor: [50, 35] }],
    [pairs[0], pairs[1], { image: [0, 100], floor: [60, 10] }],
    [pairs[0], pairs[1], { image: [0, 100], floor: [10, 10] }],
    [pairs[0], pairs[1], { image: [true, 100], floor: [33, 10] }],
    [pairs[0], pairs[1], { image: Array(2), floor: [33, 10] }],
    Array(3),
  ];
  for (const candidate of invalid) {
    assert.equal(solvePlanRegistration(floor, image, candidate, 0.01), null);
  }
  for (const tolerance of [0, -1, 2, Infinity, '0.01']) {
    assert.equal(solvePlanRegistration(floor, image, pairs, tolerance), null);
  }
  assert.equal(solvePlanRegistration(floor, { ...image, width: 0 }, pairs, 0.01), null);
});

test('registration evidence is invalidated by changed identity, size or image', () => {
  const evidence = createPlanRegistration(floor, image, pairs, 0.01);
  const saved = { ...floor, planRegistration: evidence };
  assert.ok(resolvePlanRegistration(saved, image));
  assert.notEqual(evidence.pairs[0].image, pairs[0].image);
  assert.equal(floor.planRegistration, undefined);
  for (const changes of [{ id: 'other' }, { width: 31 }, { height: 21 }, { background: '' }]) {
    assert.equal(resolvePlanRegistration({ ...saved, ...changes }, image), null);
  }
  for (const changes of [{ revision: 'sha256:' + 'b'.repeat(64) }, { height: 501 }]) {
    assert.equal(resolvePlanRegistration(saved, { ...image, ...changes }), null);
  }
  assert.equal(resolvePlanRegistration(saved, { ...image, revision: 'pending' }), null);
  const remote = { ...saved, background: 'https://example.invalid/plan.png' };
  assert.equal(resolvePlanRegistration(remote, image), null);
  assert.equal(createPlanRegistration(remote, image, pairs, 0.01), null);
  const tampered = structuredClone(saved);
  tampered.planRegistration.pairs[2].floor = [1, 2];
  assert.equal(resolvePlanRegistration(tampered, image), null);
});

test('SVG and centered 3D coordinates describe the same registered image corners', () => {
  const evidence = createPlanRegistration(floor, image, pairs, 0.01);
  const result = registeredImageGeometry({ ...floor, planRegistration: evidence }, image);
  const factor = 1000 / 30;
  nearArray(
    result.svgMatrix,
    [0, 0.01, -0.01, 0, 15, 2].map((v) => v * factor),
  );
  const expected = [
    [0, -8],
    [0, 2],
    [-5, 2],
    [-5, -8],
  ];
  result.sceneXZ.forEach((corner, i) => nearArray(corner, expected[i]));
  near(result.residualM, 0);
  assert.equal(registeredImageGeometry(floor, image), null);
});
