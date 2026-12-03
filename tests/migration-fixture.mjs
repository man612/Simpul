import { fixture } from './fixtures.mjs';

const location = { id: 'qa-location', kind: 'location', name: 'Lokasi sintetis' };

export function migrationFixture() {
  const data = fixture();
  const project = data.find(record => record.kind === 'project');
  project.locationId = location.id;
  return { version: 1, data: [location, ...data] };
}
