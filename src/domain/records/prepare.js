import { specs } from './schema.js';
import { fieldsFor } from './field-groups.js';

const managedDevice = new Set([
  ...Object.values(specs).flat().map(x => x.key),
  'role', 'technology', 'formFactor', 'ipMode', 'videoStandard', 'recorderId',
  'channelCount', 'hddCapacity', 'gateway', 'dns', 'portCount', 'portType',
  'poeBudget', 'ssid', 'wifiBand', 'pabxId', 'extensionCount', 'trunkCount',
  'sip', 'stationId', 'panelId', 'zoneCount', 'loopCount', 'voltage', 'current',
  'manual', 'terminal', 'otherRole', 'doorCount', 'readerProtocol', 'controllerId',
  'serverHost', 'serverPort', 'storage', 'printerType', 'capacityVA', 'capacityW', 'battery',
]);

// Preserve hidden managed values and every unknown field; this is not a migration.
export function prepareRecord(record, data) {
  const r = { ...record, name: record.name.trim() };
  const active = new Set(fieldsFor(r, data).map(f => f.key));
  const managed = r.kind === 'device' ? managedDevice
    : r.kind === 'cable' ? new Set(['fiberMode', 'cores', 'portAId', 'portBId', 'portA', 'portB'])
    : r.kind === 'test' ? new Set(['deviceId', 'cableId'])
    : new Set();
  const archived = { ...(r.inactiveSpecs || {}) };
  for (const k of managed) {
    if (!active.has(k) && r[k] !== undefined && r[k] !== '') {
      archived[k] = r[k];
      delete r[k];
    }
  }
  if (Object.keys(archived).length) r.inactiveSpecs = archived;
  return r;
}
