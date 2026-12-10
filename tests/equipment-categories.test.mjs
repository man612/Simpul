import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCamera } from '../src/features/visual/equipment-camera.js';
import { buildRack } from '../src/features/visual/equipment-rack.js';
import { buildCeiling } from '../src/features/visual/equipment-ceiling.js';
import { buildWall } from '../src/features/visual/equipment-wall.js';
import { buildUtility } from '../src/features/visual/equipment-utility.js';

import { readFileSync } from 'node:fs';

// Captured from main 15d7272a74d360141fa0d9e2f7c046be2137f8bb, before the extraction.
// Compare complete traces: exact structure/order/discrete values, tight
// tolerance only for continuous non-integer coordinates and dimensions.
// Math.sin/cos are implementation-approximated, so raw JSON hashes are not
// portable across JS engines. These are normalized illustrative models,
// not surveyed dimensions or engineering measurement tolerances.
const expected = JSON.parse(readFileSync(new URL('./fixtures/equipment-category-primitives.json', import.meta.url), 'utf8'));
const builders = [buildCamera, buildRack, buildCeiling, buildWall, buildUtility];
const tolerance = 1e-12;
function compareTrace(actual, baseline, path = 'trace') {
  if (Array.isArray(baseline)) {
    assert.ok(Array.isArray(actual), path + ': expected array');
    assert.equal(actual.length, baseline.length, path + ': length');
    for (let i = 0; i < baseline.length; i++) compareTrace(actual[i], baseline[i], path + '[' + i + ']');
  } else if (typeof baseline === 'number') {
    assert.equal(typeof actual, 'number', path + ': type');
    assert.ok(Number.isFinite(actual) && Number.isFinite(baseline), path + ': nonfinite number');
    // Exact counts and other nonzero integer constants; zero can be a
    // computed coordinate (e.g. cos(pi/2)) rounded differently.
    if (Number.isInteger(baseline) && baseline !== 0) assert.equal(actual, baseline, path);
    else assert.ok(Math.abs(actual - baseline) <= tolerance * Math.max(1, Math.abs(baseline)), path + ': numeric mismatch: ' + actual + ' vs ' + baseline);
  } else {
    assert.equal(actual, baseline, path);
  }
}
function capture(builder, key, detail) {
  const calls = [];
  const C = Object.fromEntries(['white','dark','black','steel','blue','glass','green','red','orange','cream','paper'].map(x => [x,x]));
  const primitives = { C, detail };
  for (const name of ['box','cyl','ring','sphere','wire','screw','led','socket','screen','panel']) {
    primitives[name] = (...args) => {
      calls.push([name,...args]);
      return { rotation: new Proxy({}, { set(_target, property, value) { calls.push(['rotation',property,value]); return true; } }) };
    };
  }
  builder(key, primitives);
  return calls;
}
const categories = [
  [
    "bullet",
    "dome",
    "ptz"
  ],
  [
    "switch",
    "patch",
    "router",
    "recorder",
    "pabx",
    "amp",
    "fiber",
    "ups"
  ],
  [
    "ap",
    "smoke",
    "heat",
    "speaker",
    "sounder"
  ],
  [
    "phone",
    "station",
    "nurse",
    "pull",
    "lamp",
    "firepanel",
    "callpoint",
    "module",
    "reader",
    "exit",
    "sensor",
    "lock",
    "outlet",
    "gps"
  ],
  [
    "pc",
    "laptop",
    "printer",
    "hdd",
    "meter",
    "battery",
    "rj45",
    "port",
    "cable",
    "spool",
    "wiring",
    "mic"
  ]
];
test('equipment category primitive calls preserve pre-extraction geometry in both detail modes', () => {
  let count = 0;
  for (const [i, keys] of categories.entries()) for (const key of keys) for (const detail of [true,false]) {
    const label = key + ':' + detail;
    assert.ok(Object.hasOwn(expected, label), label + ': missing baseline');
    compareTrace(capture(builders[i], key, detail), expected[label], label);
    count++;
  }
  assert.equal(count, Object.keys(expected).length);
});

test('primitive trace comparison tolerates last-digit rounding but rejects changed geometry and structure', () => {
  const baseline = [['box', 0.3117691453623978, 0, 'white'], ['cyl', 20], ['rotation', 'y', 0.5]];
  compareTrace([['box', 0.31176914536239786, 2.2e-17, 'white'], ['cyl', 20], ['rotation', 'y', 0.5]], baseline);
  const variants = [
    [['box', 0.3117691454, 0, 'white'], baseline[1], baseline[2]],
    [['box', 0.3117691453623978, 0, 'red'], baseline[1], baseline[2]],
    [baseline[1], baseline[0], baseline[2]],
    baseline.slice(0, 2),
    [['box', NaN, 0, 'white'], baseline[1], baseline[2]],
    [['box', Infinity, 0, 'white'], baseline[1], baseline[2]],
    [['box', '0.3117691453623978', 0, 'white'], baseline[1], baseline[2]],
    [baseline[0], ['cyl', 21], baseline[2]],
    [baseline[0], ['cyl', 20.000000000000004], baseline[2]],
    [baseline[0], baseline[1], ['rotation', 'y', 0.500001]],
    [['box', 0.3117691453623978, 0, 'white', 1], baseline[1], baseline[2]],
  ];
  for (const variant of variants) assert.throws(() => compareTrace(variant, baseline));
});
