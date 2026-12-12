import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPlanRegistration } from '../src/domain/plan-registration.js';
import { boundedRegisteredImage, registrationPairs } from '../src/domain/plan-registration-view.js';
import { readPlanImage } from '../src/features/visual/plan-image.js';

const background = 'data:image/png;base64,YQ==';
const floor = { id: 'f', kind: 'floor', width: 30, height: 20, background };

test('image metadata comes from actual digest and supplied decoder; rejects remote and excessive dimensions', async () => {
  let calls = 0;
  const decoder = async () => {
    calls++;
    return { width: 1000, height: 500 };
  };
  assert.equal(await readPlanImage('https://example.invalid/image.png', decoder), null);
  assert.equal(calls, 0);
  const result = await readPlanImage(background, decoder);
  assert.match(result.revision, /^sha256:[a-f0-9]{64}$/);
  assert.deepEqual([result.width, result.height], [1000, 500]);
  assert.equal(calls, 1);
  assert.equal(await readPlanImage(background, async () => ({ width: 5000, height: 5000 })), null);
  assert.equal(await readPlanImage(background, async () => ({ width: 0, height: 1 })), null);
  assert.equal(
    await readPlanImage(background, async () => {
      throw Error('decode');
    }),
    null,
  );
});

test('empty, sparse and nonnumeric registration inputs do not become zero coordinates', () => {
  const values = [
    ['0', '0', '50', '10'],
    ['100', '0', '50', '60'],
    ['0', '100', String(100 / 3), '10'],
  ];
  const pairs = registrationPairs(values);
  assert.deepEqual(pairs[0], { image: [0, 0], floor: [50, 10] });
  for (const value of ['', ' ', 'NaN', '-1', '101', true]) {
    const invalid = structuredClone(values);
    invalid[0][0] = value;
    assert.equal(registrationPairs(invalid), null);
  }
  assert.equal(registrationPairs([Array(4), values[1], values[2]]), null);
  assert.equal(registrationPairs(Array(3)), null);
});

test('initial rendering rejects geometry extending beyond the floor and stale revisions', async () => {
  const image = await readPlanImage(background, async () => ({ width: 1000, height: 500 }));
  const pairs = [
    { image: [0, 0], floor: [50, 10] },
    { image: [100, 0], floor: [50, 60] },
    { image: [0, 100], floor: [100 / 3, 10] },
  ];
  const evidence = createPlanRegistration(floor, image, pairs, 0.01);
  assert.ok(boundedRegisteredImage({ ...floor, planRegistration: evidence }, image));
  assert.equal(
    boundedRegisteredImage({ ...floor, width: 31, planRegistration: evidence }, image),
    null,
  );
  // A perfectly fitting control triangle does not guarantee that the remaining image fits.
  const outside = [
    { image: [50, 50], floor: [0, 0] },
    { image: [100, 50], floor: [50, 0] },
    { image: [50, 100], floor: [0, 37.5] },
  ];
  const oversized = createPlanRegistration(floor, image, outside, 0.01);
  assert.ok(oversized);
  assert.equal(boundedRegisteredImage({ ...floor, planRegistration: oversized }, image), null);
});
