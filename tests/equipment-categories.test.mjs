import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCamera } from '../src/features/visual/equipment-camera.js';
import { buildRack } from '../src/features/visual/equipment-rack.js';
import { buildCeiling } from '../src/features/visual/equipment-ceiling.js';
import { buildWall } from '../src/features/visual/equipment-wall.js';
import { buildUtility } from '../src/features/visual/equipment-utility.js';

// Baseline captured from main 15d7272a74d360141fa0d9e2f7c046be2137f8bb, before extraction.
// Fingerprints compare primitive parameters/order and mesh rotation, not pixels.
const expected = {
  "bullet:true": "dc334abb",
  "bullet:false": "dc334abb",
  "dome:true": "89d6fc15",
  "dome:false": "89d6fc15",
  "ptz:true": "39d96655",
  "ptz:false": "39d96655",
  "switch:true": "0dc98c13",
  "switch:false": "0dc98c13",
  "patch:true": "4b7d8be3",
  "patch:false": "4b7d8be3",
  "router:true": "fb9afc1b",
  "router:false": "fb9afc1b",
  "recorder:true": "a5671929",
  "recorder:false": "a5671929",
  "pabx:true": "0dc98c13",
  "pabx:false": "0dc98c13",
  "amp:true": "3b357d79",
  "amp:false": "3b357d79",
  "fiber:true": "711c522e",
  "fiber:false": "711c522e",
  "ups:true": "db3df9bb",
  "ups:false": "db3df9bb",
  "ap:true": "d8f54137",
  "ap:false": "d8f54137",
  "smoke:true": "0b27459f",
  "smoke:false": "0b27459f",
  "heat:true": "bd14eebc",
  "heat:false": "bd14eebc",
  "speaker:true": "877c5006",
  "speaker:false": "877c5006",
  "sounder:true": "aceea1b4",
  "sounder:false": "aceea1b4",
  "phone:true": "6b4383b0",
  "phone:false": "6b4383b0",
  "station:true": "6b4383b0",
  "station:false": "6b4383b0",
  "nurse:true": "70f099ba",
  "nurse:false": "70f099ba",
  "pull:true": "5bd27270",
  "pull:false": "5bd27270",
  "lamp:true": "d62a4b38",
  "lamp:false": "d62a4b38",
  "firepanel:true": "ca33d0b2",
  "firepanel:false": "ca33d0b2",
  "callpoint:true": "f51e8e1c",
  "callpoint:false": "f51e8e1c",
  "module:true": "06e09635",
  "module:false": "06e09635",
  "reader:true": "8542ad27",
  "reader:false": "8542ad27",
  "exit:true": "dfecdb7a",
  "exit:false": "dfecdb7a",
  "sensor:true": "31f295d1",
  "sensor:false": "31f295d1",
  "lock:true": "31f295d1",
  "lock:false": "31f295d1",
  "outlet:true": "8f7d7125",
  "outlet:false": "8f7d7125",
  "gps:true": "cab6c41e",
  "gps:false": "cab6c41e",
  "pc:true": "ea5f60e5",
  "pc:false": "ea5f60e5",
  "laptop:true": "5cbc46b0",
  "laptop:false": "5cbc46b0",
  "printer:true": "67e4f184",
  "printer:false": "67e4f184",
  "hdd:true": "38464397",
  "hdd:false": "38464397",
  "meter:true": "2b3b8643",
  "meter:false": "2b3b8643",
  "battery:true": "6da3e924",
  "battery:false": "6da3e924",
  "rj45:true": "f85a4ce6",
  "rj45:false": "f85a4ce6",
  "port:true": "f85a4ce6",
  "port:false": "f85a4ce6",
  "cable:true": "271e4593",
  "cable:false": "271e4593",
  "spool:true": "afb6efea",
  "spool:false": "afb6efea",
  "wiring:true": "a6461f45",
  "wiring:false": "a6461f45",
  "mic:true": "3c2c8bbf",
  "mic:false": "3c2c8bbf"
};
const builders = [buildCamera, buildRack, buildCeiling, buildWall, buildUtility];
function fingerprint(value) {
  let hash = 2166136261;
  for (const char of JSON.stringify(value)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(16).padStart(8, '0');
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
  return fingerprint(calls);
}
const categories = [
  ['bullet','dome','ptz'],
  ['switch','patch','router','recorder','pabx','amp','fiber','ups'],
  ['ap','smoke','heat','speaker','sounder'],
  ['phone','station','nurse','pull','lamp','firepanel','callpoint','module','reader','exit','sensor','lock','outlet','gps'],
  ['pc','laptop','printer','hdd','meter','battery','rj45','port','cable','spool','wiring','mic'],
];
test('equipment category primitive calls preserve pre-extraction geometry in both detail modes', () => {
  let count = 0;
  for (const [i, keys] of categories.entries()) for (const key of keys) for (const detail of [true,false]) {
    const label = key + ':' + detail;
    assert.equal(capture(builders[i],key,detail),expected[label],label);
    count++;
  }
  assert.equal(count,Object.keys(expected).length);
});
