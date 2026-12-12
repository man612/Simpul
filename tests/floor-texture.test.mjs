import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { createPlanRegistration } from '../src/domain/plan-registration.js';
import { imageRevision } from '../src/domain/plan-reference.js';
import {
  applyFloorTexture,
  registeredFloorGeometry,
} from '../src/features/visual/scene/floor-texture.js';
import { disposeRoots } from '../src/features/visual/scene/resources.js';

const background = 'data:image/png;base64,YQ==';
const floor = { id: 'f', kind: 'floor', width: 30, height: 20, background };
const corners = [
  [0, -8],
  [0, 2],
  [-5, 2],
  [-5, -8],
];

function observed(resource) {
  let count = 0;
  resource.addEventListener('dispose', () => count++);
  return () => count;
}

async function fixture() {
  const revision = await imageRevision(background);
  const image = { width: 1000, height: 500, revision };
  const pairs = [
    { image: [0, 0], floor: [50, 10] },
    { image: [100, 0], floor: [50, 60] },
    { image: [0, 100], floor: [100 / 3, 10] },
  ];
  const registered = {
    ...floor,
    planRegistration: createPlanRegistration(floor, image, pairs, 0.01),
  };
  const plane = new T.Mesh(new T.PlaneGeometry(30, 20), new T.MeshBasicMaterial());
  plane.rotation.x = -Math.PI / 2;
  const texture = new T.Texture({ width: 1000, height: 500 });
  return { floor: registered, plane, texture, width: 30, height: 20 };
}

test('registered texture corners keep top-left orientation and face upward', () => {
  const geometry = registeredFloorGeometry(corners);
  const positions = geometry.getAttribute('position');
  assert.deepEqual(
    Array.from(positions.array),
    corners.flatMap(([x, z]) => [x, 0, z]),
  );
  assert.deepEqual(Array.from(geometry.getAttribute('uv').array), [0, 1, 1, 1, 1, 0, 0, 0]);
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < normals.count; i++) assert.equal(normals.getY(i), 1);
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial());
  const ray = new T.Raycaster(new T.Vector3(-2.5, 5, -3), new T.Vector3(0, -1, 0));
  const hits = ray.intersectObject(mesh);
  assert.ok(hits.length);
  assert.ok(Math.abs(hits[0].uv.x - 0.5) < 1e-6);
  assert.ok(Math.abs(hits[0].uv.y - 0.5) < 1e-6);
  disposeRoots([mesh]);
});

test('valid texture registration replaces plane once and releases both resources on teardown', async () => {
  const f = await fixture();
  const old = observed(f.plane.geometry);
  const tex = observed(f.texture);
  const states = [];
  await applyFloorTexture({ ...f, current: () => true, report: (status) => states.push(status) });
  assert.deepEqual(states, ['registered']);
  assert.equal(old(), 1);
  assert.equal(f.plane.material.map, f.texture);
  assert.equal(f.plane.rotation.x, 0);
  assert.deepEqual(f.plane.scale.toArray(), [1, 1, 1]);
  const replacement = observed(f.plane.geometry);
  const position = f.plane.geometry.getAttribute('position');
  corners.forEach(([x, z], i) => {
    assert.ok(Math.abs(position.getX(i) - x) < 1e-6);
    assert.ok(Math.abs(position.getZ(i) - z) < 1e-6);
  });
  disposeRoots([f.plane]);
  assert.equal(replacement(), 1);
  assert.equal(tex(), 1);
});

test('stale revision or mismatched decoded dimensions falls back to contain without replacing geometry', async () => {
  for (const variant of ['revision', 'dimensions']) {
    const f = await fixture();
    if (variant === 'revision') f.floor.background = 'data:image/png;base64,Yg==';
    else f.texture.image.height = 501;
    const original = f.plane.geometry;
    const states = [];
    await applyFloorTexture({ ...f, current: () => true, report: (status) => states.push(status) });
    assert.deepEqual(states, ['stale']);
    assert.equal(f.plane.geometry, original);
    assert.equal(f.plane.rotation.x, -Math.PI / 2);
    assert.equal(f.plane.material.map, f.texture);
    disposeRoots([f.plane]);
  }
});

test('invalidated asynchronous load disposes unattached texture and never mutates new scene', async () => {
  const f = await fixture();
  const old = f.plane.geometry;
  const tex = observed(f.texture);
  let active = true;
  const states = [];
  const pending = applyFloorTexture({
    ...f,
    current: () => active,
    report: (status) => states.push(status),
  });
  active = false;
  await pending;
  assert.equal(tex(), 1);
  assert.equal(f.plane.geometry, old);
  assert.equal(f.plane.material.map, null);
  assert.deepEqual(states, []);
  disposeRoots([f.plane]);
});
