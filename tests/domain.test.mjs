import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateTool } from '../src/domain/calculations.js';
import { num } from '../src/domain/numbers.js';
import { validNum, routeLength, coverage } from '../src/domain/geometry.js';
import { formatToolResult } from '../src/features/tools/result-text.js';

const defaults = Object.freeze({
  count: '16', length: '32', slack: '2', reserve: '10', roll: '305',
  price: '1650000', bitrate: '4', days: '30', hours: '24', voltage: '12',
  current: '1', resistance: '12', watts: '10', capacity: '120',
  ip: '192.168.1.0', prefix: '24',
});
const display = (tool, patch = {}) => formatToolResult(calculateTool(tool, { ...defaults, ...patch }));
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + ' != ' + expected);

test('all seven calculator results retain existing displayed and saved-note strings', () => {
  const expected = {
    kabel: '598,4 m · 2 box · Rp3.300.000',
    cctv: '20,74 TB · 64 Mbps',
    poe: '176 W',
    ohm: '12 W · 12 Ω',
    ups: '9,6 jam (asumsi 80%)',
    drop: '12 V · 100%',
    subnet: '192.168.1.0 /24 · Mask 255.255.255.0 · Akhir 192.168.1.255 · 256 alamat',
  };
  for (const [tool, value] of Object.entries(expected)) {
    assert.equal(display(tool), value, tool);
  }
  assert.equal(display('rj45'), '');
  assert.equal(display('unknown'), '');
});

test('numeric results are independently reusable without React or display formatting', () => {
  const cable = calculateTool('kabel', defaults);
  near(cable.totalMeters, 598.4);
  assert.equal(cable.boxes, 2);
  assert.equal(cable.cost, 3300000);
  const cctv = calculateTool('cctv', defaults);
  near(cctv.storageTB, 20.736);
  assert.equal(cctv.bandwidthMbps, 64);
  near(calculateTool('poe', defaults).watts, 176);
  near(calculateTool('ups', defaults).hours, 9.6);
});

test('legacy numeric coercion, zero divisors and known cable allocation limitation are explicit', () => {
  assert.equal(num(''), 0);
  assert.equal(num('not a number'), 0);
  assert.equal(num('-5'), 0);
  assert.equal(num('2.5'), 2.5);
  assert.equal(display('ohm', { current: '0' }), '0 W · — Ω');
  assert.equal(display('ups', { watts: '0' }), '—');
  assert.equal(display('drop', { voltage: '0' }), '12 V · —%');
  assert.equal(calculateTool('kabel', { ...defaults, roll: '0' }).boxes, 0);
  // Characterization, not endorsement: total-length division is NOT individual cut allocation.
  // P2-05 must fix this intentionally with its own acceptance tests.
  assert.equal(calculateTool('kabel', {
    ...defaults, count: '7', length: '80', slack: '0', reserve: '0',
  }).boxes, 2);
});

test('IPv4 subnet edge prefixes and invalid ranges retain legacy output', () => {
  assert.deepEqual(calculateTool('subnet', { ...defaults, ip: '192.168.1.99', prefix: '26' }), {
    kind: 'subnet', valid: true, prefix: 26, network: '192.168.1.64',
    mask: '255.255.255.192', broadcast: '192.168.1.127', addresses: 64,
  });
  assert.equal(display('subnet', { ip: '255.255.255.255', prefix: '32' }),
    '255.255.255.255 /32 · Mask 255.255.255.255 · Akhir 255.255.255.255 · 1 alamat');
  const all = calculateTool('subnet', { ...defaults, prefix: '0' });
  assert.equal(all.network, '0.0.0.0');
  assert.equal(all.broadcast, '255.255.255.255');
  assert.equal(all.addresses, 2 ** 32);
  for (const patch of [{ ip: '256.1.1.1' }, { ip: '1.2.3' }, { prefix: '33' }, { prefix: '-1' }]) {
    assert.equal(display('subnet', patch), 'IP/prefix tidak valid');
  }
  // Legacy Number coercion accepts an empty octet. Strict input validation is separate.
  assert.equal(calculateTool('subnet', { ...defaults, ip: '192..1.1' }).valid, true);
});

test('route length uses physical floor dimensions and vertical distance, not screen pixels', () => {
  const a = { x: 0, y: 0, height: 0 };
  const b = { x: 100, y: 100, height: 12 };
  const floor = { width: 3, height: 4 };
  near(routeLength({}, a, b, floor), 13);
  near(routeLength({ route3d: [[100, 0, 0], [100, 100, 0]] }, a, b, floor), 19);
  assert.equal(routeLength({}, a, b, { width: 0, height: 4 }), null);
  assert.equal(routeLength({}, { ...a, x: '' }, b, floor), null);
  assert.equal(routeLength({ route3d: [[1, 2]] }, a, b, floor), null);
  assert.equal(routeLength({}, null, b, floor), null);
  assert.equal(validNum(' 1 ', 0, 2), true);
  assert.equal(validNum('', 0, 2), false);
  assert.equal(validNum(Infinity, 0, 2), false);
});

test('coverage rays stop at a recorded wall, keeping geometry as an estimate', () => {
  const camera = {
    role: 'Kamera', x: 50, y: 50, heading: 90, fov: 60, coverageDistance: 10,
  };
  const floor = { width: 20, height: 10 };
  const open = coverage(camera, floor);
  const blocked = coverage(camera, floor, [{ a: [60, 0], b: [60, 100] }]);
  assert.equal(open.length, 42);
  assert.deepEqual(open[0], [50, 50]);
  near(open[21][0], 100);
  near(open[21][1], 50);
  near(blocked[21][0], 60);
  near(blocked[21][1], 50);
  assert.ok(blocked.slice(1).every(point => point[0] <= 60 + 1e-9));
  assert.deepEqual(coverage({ ...camera, role: 'Switch' }, floor), []);
  assert.deepEqual(coverage({ ...camera, fov: 0 }, floor), []);
});
