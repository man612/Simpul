import assert from 'node:assert/strict';
import { planWorkspace, restoreWorkspace } from '../scripts/migration/workspace-plan.mjs';
import { migrationFixture } from './migration-fixture.mjs';

if (process.argv.length !== 2) throw new Error('The rehearsal accepts only the built-in synthetic fixture.');
const fixture = migrationFixture();
const { manifest, report } = planWorkspace(fixture);
const serialized = JSON.stringify(manifest);
assert.deepEqual(restoreWorkspace(JSON.parse(serialized)), fixture);
const issues = new Map();
for (const { code } of report.issues) issues.set(code, (issues.get(code) ?? 0) + 1);
console.log(JSON.stringify({
  fixture: 'synthetic-demo-plus-location',
  sourceHash: manifest.sourceHash,
  records: fixture.data.length,
  recordsByKind: report.counts,
  links: report.links.length,
  uniqueBlobs: Object.keys(manifest.blobs).length,
  fileLinks: manifest.records.reduce((count, entry) => count + entry.files.length, 0),
  manifestBytes: Buffer.byteLength(serialized),
  issues: Object.fromEntries(issues),
  restored: true,
}, null, 2));
