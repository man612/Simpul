import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { legacyKinds } from '../scripts/migration/legacy-contract.mjs';
import { planWorkspace, restoreWorkspace } from '../scripts/migration/workspace-plan.mjs';
import { migrationFixture } from './migration-fixture.mjs';

const note = (id, extra = {}) => ({ id, name: id, kind: 'note', ...extra });
const exported = (...data) => ({ version: 1, data });
const serialized = manifest => JSON.parse(JSON.stringify(manifest));
const roundTrip = source => restoreWorkspace(serialized(planWorkspace(source).manifest));

test('all 17 app record kinds round-trip with their IDs, original order and explicit references', () => {
  const source = migrationFixture();
  const untouched = structuredClone(source);
  const { manifest, report } = planWorkspace(source);
  assert.equal(source.data.length, 1171);
  assert.equal(legacyKinds.length, 17);
  assert.deepEqual(Object.keys(report.counts).sort(), [...legacyKinds].sort());
  assert.ok(Object.values(report.counts).every(count => count > 0));
  assert.ok(report.links.some(link => link.field === 'locationId' && link.status === 'resolved'));
  assert.ok(report.links.some(link => link.field === 'portAId' && link.status === 'resolved'));
  assert.ok(Object.keys(manifest.blobs).length > 0);
  assert.deepEqual(restoreWorkspace(serialized(manifest)), untouched);
  assert.deepEqual(source, untouched);
});

test('ordering of object keys has no effect on determinism and workspace revision is preserved', () => {
  const source = {
    id: 'local', revision: 42, data: [note('one', { specs: { z: null, a: 0 } })],
    updatedAt: '2026-12-03T00:00:00Z', futureMetadata: ['legacy', false],
  };
  const shuffled = {
    data: [{ name: 'one', kind: 'note', specs: { a: 0, z: null }, id: 'one' }],
    futureMetadata: source.futureMetadata, revision: source.revision, id: source.id, updatedAt: source.updatedAt,
  };
  assert.deepEqual(planWorkspace(source), planWorkspace(shuffled));
  assert.deepEqual(roundTrip(source), source);
});

test('same-name sites stay separate and ambiguous or damaged references are reported without changing the payload', () => {
  const source = exported(
    { id: 'building-one', kind: 'site', name: 'Gedung' },
    { id: 'building-two', kind: 'site', name: 'Gedung' },
    { id: 'loop-a', kind: 'site', name: 'A', locationId: 'loop-b' },
    { id: 'loop-b', kind: 'site', name: 'B', locationId: 'loop-a' },
    { id: 'floor', kind: 'floor', name: 'L1', siteId: 'missing', width: 0, height: '' },
    { id: 'device', kind: 'device', name: 'Perangkat', floorId: 'floor', roomId: 10, inactiveSpecs: { recorderId: 'unknown' } },
    { id: 'port', kind: 'port', name: 'Port', deviceId: 'device', connected: 'port' },
    { id: 'cable', kind: 'cable', name: 'Kabel', from: 'building-one', portAId: 'port' },
    note('unrecognized', {
      kind: 'future-record', deviceId: 'opaque',
      nested: JSON.parse('{"__proto__":{"preserve":true},"future":[false,null,0,""]}'),
    }),
  );
  const { report } = planWorkspace(source);
  assert.deepEqual(report.issues.filter(issue => issue.code === 'site-without-explicit-parent').map(issue => issue.recordId),
    ['building-one', 'building-two']);
  assert.deepEqual(report.issues.find(issue => issue.code === 'location-cycle').recordIds, ['loop-a', 'loop-b']);
  for (const code of ['missing-target', 'wrong-target-kind', 'invalid-reference', 'self-reference', 'terminal-owner-mismatch', 'unknown-kind']) {
    assert.ok(report.issues.some(issue => issue.code === code), code);
  }
  assert.ok(!report.links.some(link => link.targetId === 'opaque' || link.targetId === 'unknown'));
  assert.deepEqual(roundTrip(source), source);
});

test('file paths retain their own headers, ordering and metadata while byte hashes deduplicate blobs', () => {
  const bytes = Buffer.from([0, 41, 79, 200, 255]);
  const encoded = bytes.toString('base64');
  const source = exported(
    {
      id: 'floor', kind: 'floor', name: 'Denah', background: 'data:image/png;base64,' + encoded,
      modelGLB: 'data:model/gltf-binary;base64,' + encoded, modelName: 'fixture.glb',
      cadLines: [[[0, 0], [100, 100]]], walls: [{ id: 'wall-1', a: [0, 0], b: [100, 0] }],
    },
    {
      id: 'point', kind: 'device', name: 'Titik', modelGLB: 'data:model/gltf-binary;base64,' + encoded,
      attachments: [
        { name: 'gambar', type: 'image/png', url: 'data:image/png;BASE64,' + encoded, customFlag: false },
        { name: 'unsupported', url: 'data:text/plain,hello%20world' },
        { name: 'bad', url: 'data:text/plain;base64,?=' },
        { name: 'empty', url: '' },
        { name: 'external', url: 'https://fixture.invalid/example' },
      ],
    },
  );
  const { manifest, report } = planWorkspace(source);
  const hash = createHash('sha256').update(bytes).digest('hex');
  assert.deepEqual(manifest.blobs, { [hash]: encoded });
  assert.equal(manifest.records.flatMap(entry => entry.files).length, 4);
  assert.equal(report.issues.filter(issue => issue.code === 'unextracted-file-value').length, 3);
  assert.deepEqual(roundTrip(source), source);
});

test('rejects duplicate and malformed identities, unknown versions, and unreconciled IndexedDB snapshots', () => {
  assert.throws(() => planWorkspace(exported(note('one'), note('one'))), /Duplicate record ID/);
  assert.throws(() => planWorkspace(exported(note(''))), /Malformed record/);
  assert.throws(() => planWorkspace(exported({ kind: 'device', id: 'q' })), /Malformed record/);
  assert.throws(() => planWorkspace({ version: 5, data: [] }), /version 1 JSON export/);
  assert.throws(() => planWorkspace({ id: 'local', revision: -1, data: [] }), /valid revision/);
  assert.throws(() => planWorkspace({ revision: 1, dirty: true, base: null, data: [] }), /separate backup and reconciliation/);
  assert.throws(() => planWorkspace(exported(note('q', { nan: NaN }))), /Expected a JSON value/);
  assert.deepEqual(roundTrip(exported()), exported());
});

test('rollback refuses corrupted, missing or extraneous blobs and changed record metadata', () => {
  const source = exported(note('has-file', { attachments: [{ url: 'data:text/plain;base64,YQ==' }] }));
  const { manifest: original } = planWorkspace(source);
  const [hash] = Object.keys(original.blobs);
  const experiments = [
    [manifest => { manifest.blobs[hash] = 'Yg=='; }, /checksum mismatch/],
    [manifest => { delete manifest.blobs[hash]; }, /Missing staged blob/],
    [manifest => { manifest.blobs.extra = 'Yg=='; }, /Unreferenced staged blob/],
    [manifest => { manifest.records[0].files[0].field = '__proto__'; }, /Invalid staged file link/],
    [manifest => { manifest.records[0].files.push(manifest.records[0].files[0]); }, /Duplicate or occupied staged file slot/],
    [manifest => { manifest.records[0].record.name = 'changed'; }, /Workspace checksum mismatch/],
  ];
  for (const [mutate, error] of experiments) {
    const manifest = serialized(original);
    mutate(manifest);
    assert.throws(() => restoreWorkspace(manifest), error);
  }
});
