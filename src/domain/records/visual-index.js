import { num } from '../numbers.js';

// A derived index over one immutable project scope, never a second data store.
// Preserve source order and the first match semantics of the original find().
export function indexVisualScope(scope) {
  const byId = new Map();
  const byKind = new Map();
  const devicesByFloor = new Map();
  const roomsByFloor = new Map();
  const cablesByEndpoint = new Map();
  const alerts = [];
  let cableEstimate = 0;
  let expenseTotal = 0;

  function append(map, key, record) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(record);
  }
  for (const record of scope) {
    if (!byId.has(record.id)) byId.set(record.id, record);
    append(byKind, record.kind, record);
    if (record.kind === 'device') {
      append(devicesByFloor, record.floorId, record);
      if (record.status === 'Gangguan') alerts.push(record);
    } else if (record.kind === 'room') {
      append(roomsByFloor, record.floorId, record);
    } else if (record.kind === 'cable') {
      for (const id of new Set([record.from, record.to, record.portAId, record.portBId])) {
        append(cablesByEndpoint, id, record);
      }
      // Keep the original addition order and legacy numeric coercion.
      cableEstimate = cableEstimate + num(record.estimate) + num(record.slack);
    } else if (record.kind === 'expense') {
      expenseTotal += num(record.quantity) * num(record.price);
    }
  }
  const empty = [];
  return {
    byId,
    byKind,
    floors: byKind.get('floor') || empty,
    allDevices: byKind.get('device') || empty,
    cables: byKind.get('cable') || empty,
    ports: byKind.get('port') || empty,
    alerts,
    cableEstimate,
    expenseTotal,
    devicesAt: id => devicesByFloor.get(id) || empty,
    roomsAt: id => roomsByFloor.get(id) || empty,
    relatedTo: id => cablesByEndpoint.get(id) || empty,
    count: kind => byKind.get(kind)?.length || 0,
  };
}
