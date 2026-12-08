import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fieldGroups, fieldsFor } from '../src/domain/records/field-groups.js';
import { refOptions, changeField } from '../src/domain/records/relationships.js';
import { validate, warnings } from '../src/domain/records/validation.js';
import { prepareRecord } from '../src/domain/records/prepare.js';
import { systemDefinitions, statusOptions, schemas, specs } from '../src/domain/records/schema.js';
import { indexContext, searchableRecord } from '../src/domain/records/context.js';
import * as legacyForms from '../src/form-logic.js';
import * as legacyContext from '../src/context-model.js';
import * as model from '../src/model.js';

const fixture = JSON.parse(readFileSync(new URL('./form-behavior.fixture.json', import.meta.url), 'utf8'));
const { data, scenarios, changes } = fixture;

// Fixed expectations captured by running the pre-refactor pure functions at fixture.baseline.
// This is a compact regression fingerprint, not cryptographic verification.
function fingerprint(value) {
  let hash = 14695981039346656037n;
  for (const ch of JSON.stringify(value)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(ch.codePointAt(0))) * 1099511628211n);
  }
  return hash.toString(16).padStart(16, '0');
}

function formOutput(record) {
  const fields = fieldsFor(record, data);
  return {
    groups: fieldGroups(record, data),
    fields,
    refs: fields.filter(f => f.type.startsWith('ref:')).map(f => [f.key, refOptions(record, f, data)]),
    errors: validate(record, data),
    warnings: warnings(record, data),
    prepared: prepareRecord(record, data),
    statuses: statusOptions(record.kind),
  };
}

test('form metadata, validation, warnings and save normalization match pre-refactor behavior', () => {
  assert.equal(scenarios.length, 106);
  const before = structuredClone(data);
  for (const { name, record, fingerprint: expected } of scenarios) {
    const original = structuredClone(record);
    assert.equal(fingerprint(formOutput(record)), expected, name);
    assert.deepEqual(record, original, name + ': mutated input');
  }
  assert.deepEqual(data, before);
});

test('field changes preserve relationship transitions without mutating input', () => {
  assert.equal(changes.length, 11);
  for (const { name, record, key, value, expected } of changes) {
    const original = structuredClone(record);
    assert.deepEqual(changeField(record, key, value, data), expected, name);
    assert.deepEqual(record, original);
  }
});

test('legacy module entry points share the exact same implementations and context cache', () => {
  assert.equal(legacyForms.fieldGroups, fieldGroups);
  assert.equal(legacyForms.fieldsFor, fieldsFor);
  assert.equal(legacyForms.refOptions, refOptions);
  assert.equal(legacyForms.changeField, changeField);
  assert.equal(legacyForms.validate, validate);
  assert.equal(legacyForms.warnings, warnings);
  assert.equal(legacyForms.prepareRecord, prepareRecord);
  assert.equal(legacyForms.statusOptions, statusOptions);
  assert.equal(legacyContext.indexContext, indexContext);
  assert.equal(legacyContext.searchableRecord, searchableRecord);
  assert.equal(legacyContext.indexContext(data), indexContext(data));
  assert.equal(model.schemas, schemas);
  assert.equal(model.specs, specs);
  assert.deepEqual(model.systems.map(([id, label, , color]) => [id, label, color]), systemDefinitions);
  assert.equal(model.systems.length, 10);
});

test('inactive device values and unknown metadata are retained, not deleted', () => {
  const record = {
    id: 'draft', kind: 'device', name: '  Kamera  ', system: 'cctv',
    role: 'Kamera', technology: 'Analog HD', ip: '192.168.0.4',
    bitrate: '4', unknownMetadata: { imported: true }, inactiveSpecs: { old: 'keep' },
  };
  const result = prepareRecord(record, data);
  assert.equal(result.name, 'Kamera');
  assert.equal(result.ip, undefined);
  assert.equal(result.bitrate, undefined);
  assert.deepEqual(result.inactiveSpecs, { old: 'keep', ip: '192.168.0.4', bitrate: '4' });
  assert.deepEqual(result.unknownMetadata, record.unknownMetadata);
  assert.equal(record.ip, '192.168.0.4');
});

test('references respect physical location across projects and terminal ownership', () => {
  const note = { kind: 'note', id: 'draft', name: 'X', projectId: 'p1' };
  const field = { key: 'deviceId', type: 'ref:device' };
  const choices = refOptions(note, field, data).map(x => x.value);
  assert.ok(choices.includes('shared'));
  assert.ok(!choices.includes('foreign'));
  const cable = { kind: 'cable', id: 'draft', from: 'cam', to: 'sw', projectId: 'p1' };
  assert.deepEqual(refOptions(cable, { key: 'portAId', type: 'ref:port' }, data).map(x => x.value), ['pa', 'pd']);
});
