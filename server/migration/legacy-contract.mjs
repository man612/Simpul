import { legacyRecordKinds } from '../../shared/contracts/record-kinds.js';

const contextFields = { projectId: ['project'], siteId: ['site'], floorId: ['floor'], roomId: ['room'] };
const location = ['location', 'site'];
const device = ['device'];

export const legacyKinds = [...legacyRecordKinds];
const knownKinds = new Set(legacyKinds);

// Only fields with concrete ID semantics in the legacy editor or context index are listed.
const kindFields = {
  project: { locationId: location },
  site: { locationId: location },
  floor: { locationId: location },
  device: {
    locationId: location, recorderId: device, panelId: device,
    stationId: device, pabxId: device, controllerId: device,
  },
  cable: { from: device, to: device, portAId: ['port'], portBId: ['port'], wiringId: ['wiring'] },
  port: { deviceId: device, connected: ['port'] },
  note: { deviceId: device },
  task: { deviceId: device },
  test: { deviceId: device, cableId: ['cable'] },
  service: { deviceId: device },
};

function locationCycles(records, byId) {
  const visited = new Set();
  const cycles = [];
  for (const { id, kind } of records) {
    if (kind !== 'site' || visited.has(id)) continue;
    const path = new Set();
    let next = byId.get(id);
    while (next?.kind === 'site' && !visited.has(next.id) && !path.has(next.id)) {
      path.add(next.id);
      next = byId.get(next.locationId);
    }
    if (next?.kind === 'site' && path.has(next.id)) {
      const ids = [...path];
      cycles.push({ code: 'location-cycle', recordIds: ids.slice(ids.indexOf(next.id)) });
    }
    for (const id of path) visited.add(id);
  }
  return cycles;
}

export function inspectRelationships(records) {
  const byId = new Map(records.map(record => [record.id, record]));
  const counts = new Map(legacyKinds.map(kind => [kind, 0]));
  const links = [];
  const issues = [];
  for (const record of records) {
    const { id, kind } = record;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    if (!knownKinds.has(kind)) issues.push({ code: 'unknown-kind', recordId: id, kind });
    if (kind === 'site' && !record.locationId) issues.push({ code: 'site-without-explicit-parent', recordId: id });

    const specificFields = Object.hasOwn(kindFields, kind) ? kindFields[kind] : {};
    const fields = { ...contextFields, ...specificFields };
    for (const [field, expectedKinds] of Object.entries(fields)) {
      const targetId = record[field];
      if (targetId === '' || targetId === null || targetId === undefined) continue;
      const target = byId.get(targetId);
      let status = 'resolved';
      if (typeof targetId !== 'string') status = 'invalid-reference';
      else if (!target) status = 'missing-target';
      else if (!expectedKinds.includes(target.kind)) status = 'wrong-target-kind';
      else if (targetId === id) status = 'self-reference';
      const link = { recordId: id, field, expectedKinds, targetId, status };
      links.push(link);
      if (status !== 'resolved') issues.push({ code: status, recordId: id, field });
    }
    if (kind === 'cable') {
      for (const [field, endpoint] of [['portAId', 'from'], ['portBId', 'to']]) {
        const port = byId.get(record[field]);
        if (port?.kind === 'port' && record[endpoint] && port.deviceId !== record[endpoint]) {
          issues.push({ code: 'terminal-owner-mismatch', recordId: id, field });
        }
      }
    }
  }
  issues.push(...locationCycles(records, byId));
  return { counts: Object.fromEntries(counts), links, issues };
}
