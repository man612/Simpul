import { systemDefinitions } from './schema.js';
import { indexContext, documentTargets, locationOptions } from './context.js';

export function refOptions(r, f, data) {
  if (f.key === 'locationId') return locationOptions(r, data);
  const idx = indexContext(data);
  const eligible = documentTargets(r, f, data);
  let rows = data.filter(x =>
    x.kind === f.type.slice(4) && x.id !== r.id &&
    (!r.projectId || x.projectId === r.projectId || eligible?.(x))
  );

  if (f.key === 'floorId' && r.siteId) rows = rows.filter(x => x.siteId === r.siteId);
  if (f.key === 'roomId' && r.floorId) rows = rows.filter(x => x.floorId === r.floorId);
  if (f.key === 'roomId' && r.siteId) rows = rows.filter(x => idx.by.get(x.floorId)?.siteId === r.siteId);
  if (f.key === 'portAId' || f.key === 'portBId') {
    rows = rows.filter(x => x.deviceId === (f.key === 'portAId' ? r.from : r.to));
  }
  if (f.key === 'connected' && r.portRole === 'Pass-through / penghubung') {
    rows = rows.filter(x => x.deviceId === r.deviceId && x.portRole === 'Pass-through / penghubung');
  }
  if (f.key === 'to') rows = rows.filter(x => x.id !== r.from);
  if (f.key === 'from') rows = rows.filter(x => x.id !== r.to);

  const role = {
    recorderId: ['cctv', 'NVR / DVR'],
    panelId: ['fire', 'Panel kontrol'],
    stationId: ['nurse', 'Master station'],
    pabxId: ['pabx', 'Unit PABX'],
    controllerId: ['access', 'Controller'],
  }[f.key];
  if (role) rows = rows.filter(x => x.system === role[0] && (!x.role || x.role === role[1]));
  return rows.map(x => ({
    value: x.id,
    label: x.name,
    description: [
      x.role, systemDefinitions.find(s => s[0] === x.system)?.[1], idx.by.get(x.floorId)?.name,
    ].filter(Boolean).join(' · '),
  }));
}

export function changeField(r, k, v, data) {
  const n = { ...r, [k]: v };
  const clear = keys => keys.forEach(x => { n[x] = ''; });

  if (!r.projectId && v && [
    'siteId', 'floorId', 'roomId', 'deviceId', 'from', 'to', 'cableId', 'recorderId',
    'panelId', 'stationId', 'pabxId', 'wiringId', 'portAId', 'portBId', 'connected',
  ].includes(k)) {
    const linked = data.find(x => x.id === v);
    if (linked?.projectId) n.projectId = linked.projectId;
  }
  if (k === 'projectId' && v !== r.projectId) {
    clear([
      'siteId', 'floorId', 'roomId', 'deviceId', 'from', 'to', 'portAId', 'portBId',
      'connected', 'wiringId', 'cableId', 'recorderId', 'panelId', 'stationId',
      'pabxId', 'controllerId',
    ]);
  }
  if (k === 'siteId' && v !== r.siteId) clear(['floorId', 'roomId']);
  if (k === 'floorId' && v !== r.floorId) {
    clear(['roomId']);
    if (v) n.siteId = data.find(x => x.id === v)?.siteId || n.siteId || '';
  }
  if (k === 'roomId' && v) {
    n.floorId = data.find(x => x.id === v)?.floorId || n.floorId;
    n.siteId = data.find(x => x.id === n.floorId)?.siteId || n.siteId;
  }
  if (k === 'deviceId' && v !== r.deviceId && r.kind === 'port') clear(['connected']);
  if (k === 'portRole' && v !== r.portRole) clear(['connected']);
  if (k === 'from' && v !== r.from) clear(['portAId', 'portA']);
  if (k === 'to' && v !== r.to) clear(['portBId', 'portB']);
  if (k === 'system' && v !== r.system) {
    clear(['role', 'technology', 'recorderId', 'panelId', 'stationId', 'pabxId', 'controllerId']);
  }
  if (k === 'role' && v !== r.role) clear(['technology']);
  if (k === 'targetType' && v !== r.targetType) clear(['deviceId', 'cableId']);
  return n;
}
