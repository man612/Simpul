import { createHash } from 'node:crypto';
import { demoRecords, demoSummary } from '../seed-demo.mjs';

export const projectName = 'Klinik Arunika';
export const cameraName = 'KLINIK-L1-CAM-01';
export const listRecordCount = 5000;
export const listQuery = 'qa-list-target';

export function fixture(name = 'demo') {
  if (name === 'empty') return [];
  if (name === 'demo') return structuredClone(demoRecords);
  if (name !== 'large') throw new Error('Unknown synthetic fixture: ' + name);
  return [
    ...structuredClone(demoRecords),
    ...Array.from({ length: listRecordCount }, (_, index) => ({
      id: 'qa-list-' + index,
      kind: 'note',
      name: index === 0 ? listQuery : 'Catatan sintetis ' + (index + 1),
      notes: 'Fixture P0-01',
      updatedAt: '2026-12-03T04:00:00.000Z',
    })),
  ];
}

export function describeFixture(name, records) {
  const json = JSON.stringify(records);
  return {
    name,
    demoVersion: demoSummary.dataset,
    records: records.length,
    bytes: Buffer.byteLength(json),
    sha256: createHash('sha256').update(json).digest('hex'),
  };
}
