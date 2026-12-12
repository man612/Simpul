import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import {
  capturePlanReference,
  imageRevision,
  imageRevisionLimit,
  planReferenceState,
} from '../src/domain/plan-reference.js';

const background = 'data:image/png;base64,YQ==';

test('embedded plan revision hashes exact URI and never trusts a remote locator', async () => {
  const expected = 'sha256:' + createHash('sha256').update(background).digest('hex');
  assert.equal(await imageRevision(background), expected);
  assert.notEqual(await imageRevision('data:image/jpeg;base64,YQ=='), expected);
  assert.equal(await imageRevision('https://example.invalid/plan.png'), 'unverified');
  assert.equal(await imageRevision('data:image/png'), 'unverified');
  assert.equal(
    await imageRevision('data:image/png,' + 'a'.repeat(imageRevisionLimit)),
    'unverified',
  );
  assert.equal(await imageRevision(null), 'none');
});

test('revision and projection changes preserve recorded calibration but flag review', async () => {
  const floor = { width: 30, height: 21, background };
  const referenceSource = await capturePlanReference(floor);
  const revision = referenceSource.revision;
  const saved = { ...floor, planScale: { referenceSource } };
  assert.equal(planReferenceState(saved, revision), 'same-image');
  assert.equal(planReferenceState(saved, 'pending'), 'pending');
  assert.equal(planReferenceState(saved, 'unverified'), 'unverified');
  assert.equal(planReferenceState(saved, revision, true), 'legacy-projection');
  assert.equal(planReferenceState({ ...saved, width: 60, height: 42 }, revision), 'same-image');
  assert.equal(planReferenceState({ ...saved, height: 10 }, revision), 'projection-changed');
  assert.equal(planReferenceState({ ...saved, background: '' }, 'none'), 'changed');
  const other = await imageRevision('data:image/png;base64,Yg==');
  assert.equal(planReferenceState(saved, other), 'changed');
  assert.deepEqual(saved.planScale.referenceSource, referenceSource);
  assert.equal(planReferenceState(floor, revision), 'unbound');
});

test('missing image and unavailable source are distinct and cannot become registered by default', async () => {
  const floor = { width: 30, height: 10 };
  const referenceSource = await capturePlanReference(floor);
  const saved = { ...floor, planScale: { referenceSource } };
  assert.equal(planReferenceState(saved, 'none'), 'none');
  assert.equal(planReferenceState({ ...saved, background }, 'pending'), 'changed');
  const external = { ...floor, background: 'https://example.invalid/plan.png' };
  const source = await capturePlanReference(external);
  const stored = { ...external, planScale: { referenceSource: source } };
  assert.equal(planReferenceState(stored, 'unverified'), 'unverified');
});
