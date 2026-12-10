import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { buildScene } from '../src/features/visual/scene/buildScene.js';
import { systemColor } from '../src/features/visual/scene/system-color.js';
import { systemDefinitions } from '../src/domain/records/schema.js';
import {
  createEquipmentCache, releaseSceneContents, disposeRoots, importedRoots, retainImported,
} from '../src/features/visual/scene/resources.js';
import { createFrameScheduler } from '../src/features/visual/scene/frame-scheduler.js';
import { sameSceneInputs } from '../src/features/visual/scene/scene-inputs.js';

function observe(resource) {
  let count = 0;
  resource.addEventListener('dispose', () => count++);
  return () => count;
}

function makeTemplate() {
  const group = new T.Group();
  group.add(new T.Mesh(new T.BoxGeometry(), new T.MeshLambertMaterial()));
  return group;
}

function makeEngine(factory = makeTemplate) {
  return {
    root: new T.Group(), equipmentCache: createEquipmentCache(factory),
    importedRoots: new Set(), deviceGroups: new Map(), guides: new Map(),
    objects: [], anchors: [],
  };
}

test('detached shared generic models are retained until the renderer releases ownership', () => {
  let created = 0;
  const e = makeEngine(() => { created++; return makeTemplate(); });
  e.equipmentCache.beginBuild();
  const a = e.equipmentCache.clone('camera'), b = e.equipmentCache.clone('camera');
  e.root.add(a, b);
  const geometry = a.children[0].geometry, material = a.children[0].material;
  const geoDisposed = observe(geometry), matDisposed = observe(material);
  assert.equal(b.children[0].geometry, geometry);
  // Both generic placeholders may have been replaced by custom GLB models.
  a.removeFromParent();
  b.removeFromParent();
  releaseSceneContents(e);
  assert.equal(geoDisposed(), 0);
  e.equipmentCache.beginBuild();
  const c = e.equipmentCache.clone('camera');
  e.root.add(c);
  e.equipmentCache.prune();
  assert.equal(c.children[0].geometry, geometry);
  assert.equal(created, 1);
  releaseSceneContents(e, true);
  assert.equal(geoDisposed(), 1);
  assert.equal(matDisposed(), 1);
  assert.equal(e.equipmentCache.size, 0);
  assert.equal(e.root.children.length, 0);
});

test('unused cached types are pruned only after the old scene has been released', () => {
  const e = makeEngine();
  e.equipmentCache.beginBuild();
  const a = e.equipmentCache.clone('camera');
  const b = e.equipmentCache.clone('switch');
  e.root.add(a, b);
  const aDisposed = observe(a.children[0].geometry);
  const bDisposed = observe(b.children[0].geometry);
  releaseSceneContents(e);
  e.equipmentCache.beginBuild();
  e.root.add(e.equipmentCache.clone('switch'));
  e.equipmentCache.prune();
  assert.equal(aDisposed(), 1);
  assert.equal(bDisposed(), 0);
  assert.equal(e.equipmentCache.size, 1);
  releaseSceneContents(e, true);
  assert.equal(aDisposed(), 1);
  assert.equal(bDisposed(), 1);
});

test('all imported scenes and texture slots are released once, including detached alternatives', () => {
  const e = makeEngine();
  const normal = new T.Texture(), color = new T.Texture(), roughness = new T.Texture();
  const geometry = new T.BoxGeometry();
  const material = new T.MeshStandardMaterial({ map: color, normalMap: normal, roughnessMap: roughness });
  const alternative = new T.MeshStandardMaterial({ normalMap: normal });
  const first = new T.Group(), second = new T.Group();
  first.add(new T.Mesh(geometry, material));
  second.add(new T.Mesh(geometry, alternative));
  const counts = [geometry, material, alternative, color, normal, roughness].map(observe);
  const gltf = { scene: first, scenes: [first, second] };
  assert.deepEqual(importedRoots(gltf), [first, second]);
  retainImported(e, gltf);
  e.root.add(first);
  releaseSceneContents(e);
  assert.deepEqual(counts.map(read => read()), [1, 1, 1, 1, 1, 1]);
  assert.equal(e.importedRoots.size, 0);
  releaseSceneContents(e, true);
  assert.deepEqual(counts.map(read => read()), [1, 1, 1, 1, 1, 1]);
});

test('resource exclusion preserves geometry and material still used by retained roots', () => {
  const a = makeTemplate(), b = a.clone(true);
  const geometry = a.children[0].geometry;
  const disposed = observe(geometry);
  assert.equal(disposeRoots([a], [b]), 0);
  assert.equal(disposed(), 0);
  disposeRoots([a, b]);
  assert.equal(disposed(), 1);
});

test('frame scheduler coalesces renders, invalidates cancelled callbacks, and closes all slots', () => {
  let sequence = 0;
  const callbacks = new Map(), cancelled = [], executed = [];
  const frames = createFrameScheduler(fn => {
    const id = sequence++;
    callbacks.set(id, fn);
    return id;
  }, id => cancelled.push(id));
  const fire = id => callbacks.get(id)(12);
  assert.equal(frames.schedule('render', () => executed.push('render')), true);
  assert.equal(frames.schedule('render', () => executed.push('duplicate')), false);
  frames.schedule('camera', () => executed.push('old'));
  frames.cancel('camera');
  frames.schedule('camera', () => executed.push('new'));
  fire(1);
  fire(0);
  fire(2);
  assert.deepEqual(executed, ['render', 'new']);
  frames.schedule('visual', () => executed.push('late'));
  frames.schedule('damping', () => executed.push('late'));
  frames.close();
  frames.close();
  fire(3); fire(4);
  assert.deepEqual(executed, ['render', 'new']);
  assert.deepEqual(cancelled, [1, 3, 4]);
  assert.equal(frames.size, 0);
  assert.equal(frames.schedule('render', () => {}), false);
});

test('scene input comparison skips equivalent shallow copies but catches real record changes', () => {
  const previous = {
    floor: { id: 'f', width: 20, walls: [] },
    rooms: [{ id: 'r', bounds: [1, 2, 3, 4] }],
    devices: [{ id: 'a', x: 20, y: 30, status: 'Terpasang' }],
    cables: [{ id: 'c', from: 'a', to: 'b' }],
  };
  const next = Object.fromEntries(Object.entries(previous).map(([key, value]) =>
    [key, Array.isArray(value) ? value.map(record => ({ ...record })) : { ...value }]));
  assert.equal(sameSceneInputs(null, next), false);
  assert.equal(sameSceneInputs(previous, next), true);
  assert.equal(sameSceneInputs(previous, { ...next, floor: { ...next.floor, width: 21 } }), false);
  assert.equal(sameSceneInputs(previous, { ...next, devices: [{ ...next.devices[0], x: 21 }] }), false);
  assert.equal(sameSceneInputs(previous, { ...next, devices: [{ ...next.devices[0], notes: 'changed' }] }), false);
  assert.equal(sameSceneInputs(previous, { ...next, rooms: [{ ...next.rooms[0], bounds: [1, 2, 3, 4] }] }), false);
  assert.equal(sameSceneInputs(previous, { ...next, cables: [] }), false);
});

test('scene builds connected devices and cable routes without a caller-provided color callback', () => {
  const e = makeEngine();
  let renders = 0;
  Object.assign(e, { w: 20, h: 14, span: 20, animate() {}, render() { renders++; } });
  const host = { dataset: {} };
  const floor = { id: 'floor', width: 20, height: 14 };
  const devices = [
    { id: 'a', kind: 'device', name: 'Camera', system: 'cctv', x: 20, y: 30 },
    { id: 'b', kind: 'device', name: 'Switch', system: 'lan', x: 70, y: 60 },
  ];
  const cables = [
    { id: 'c', from: 'a', to: 'b', system: 'lan' },
    { id: 'd', from: 'a', to: 'b', system: 'unrecognized', route3d: [[40, 50, 1.2]] },
  ];
  try {
    buildScene({ e, host, floor, rooms: [], devices, cables, selected: null,
      walls: true, routes: true, isCurrent: current => current === e });
    assert.equal(renders, 1);
    assert.equal(e.anchors.length, 2);
    assert.equal(e.routeGroup.children.length, 2);
    assert.equal(e.routeGroup.children[0].material.color.getHexString(), new T.Color('#398768').getHexString());
    assert.equal(e.routeGroup.children[1].material.color.getHexString(), new T.Color('#747b84').getHexString());
    assert.equal(e.routeGroup.children[0].userData.routeKind, 'illustrative');
    assert.equal(e.routeGroup.children[1].userData.routeKind, 'recorded');
    assert.equal(host.dataset.sceneBuilds, '1');
    for (const [id, , color] of systemDefinitions) assert.equal(systemColor(id), color);
    assert.equal(systemColor(undefined), '#747b84');
  } finally {
    releaseSceneContents(e, true);
  }
});
