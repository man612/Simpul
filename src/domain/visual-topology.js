import { inLayer } from './plan-geometry.js';

// This is the existing one-hop, floor-local physical diagram, not a network
// routing model. Preserve source order, selected-device priority and self-loops.
export function selectTopology(devices, cables, selected, layer) {
  const pool = devices.filter(device => inLayer(device, layer));
  const byId = new Map();
  for (const device of devices) {
    if (!byId.has(device.id)) byId.set(device.id, device);
  }
  const root = byId.get(selected) || pool.find(device => device.role === 'Switch') || pool[0];
  const connected = root ? cables.filter(cable =>
    byId.has(cable.from) && byId.has(cable.to) &&
    (cable.from === root.id || cable.to === root.id)
  ) : [];
  const neighbors = [...new Set(connected.map(cable =>
    cable.from === root.id ? cable.to : cable.from
  ))].map(id => byId.get(id)).filter(Boolean);
  const nodes = root ? [root, ...neighbors] : [];
  const cols = 3;
  const W = 640;
  const H = Math.max(430, Math.ceil(neighbors.length / cols) * 112 + 150);
  const xy = new Map(nodes.map((node, i) => [
    node.id, i === 0 ? [320, 60] : [115 + ((i - 1) % cols) * 205, 170 + Math.floor((i - 1) / cols) * 112],
  ]));
  return { pool, root, connected, neighbors, nodes, W, H, xy };
}
