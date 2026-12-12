import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { createSceneCamera } from '../src/features/visual/scene/camera-controller.js';
import { createScenePainter } from '../src/features/visual/scene/scene-painter.js';
import { createFrameScheduler } from '../src/features/visual/scene/frame-scheduler.js';

function cameraFixture(reduced = true) {
  const camera = new T.OrthographicCamera(-10, 10, 10, -10, 0.1, 500);
  camera.position.set(12, 20, 15);
  const target = new T.Vector3();
  let updates = 0,
    renders = 0,
    time = 0,
    seq = 0;
  const controls = {
    target,
    enableDamping: !reduced,
    update() {
      updates++;
      camera.updateMatrixWorld(true);
    },
  };
  const scheduled = new Map();
  const frames = createFrameScheduler(
    (cb) => {
      const id = ++seq;
      scheduled.set(id, cb);
      return id;
    },
    () => {},
  );
  const el = { clientWidth: 390, clientHeight: 600 };
  const sizes = [];
  const renderer = {
    setSize(...args) {
      sizes.push(args);
    },
  };
  const group = new T.Group();
  const anchors = [{ id: 'a', center: new T.Vector3(2, 1, 3), group, meters: 0.2 }];
  const bounds = new T.Box3(new T.Vector3(-10, -0.18, -7), new T.Vector3(10, 3, 7));
  const controller = createSceneCamera({
    camera,
    controls,
    el,
    renderer,
    bounds,
    span: 20,
    maxHeight: 3,
    frames,
    reduced: { matches: reduced },
    render: () => {
      renders++;
    },
    getAnchors: () => anchors,
    now: () => time,
  });
  return {
    camera,
    target,
    controls,
    frames,
    el,
    sizes,
    controller,
    scheduled,
    advance(t) {
      time = t;
      const callbacks = [...scheduled.values()];
      scheduled.clear();
      callbacks.forEach((cb) => cb(t));
    },
    counters: () => ({ updates, renders }),
  };
}

test('camera retains fit, top view, focus, clamped zoom and resize without animation under reduced motion', () => {
  const f = cameraFixture();
  const { controller: c, camera, target, frames } = f;
  c.fit();
  assert.deepEqual(f.sizes, [[390, 600, false]]);
  assert.equal(c.getView().viewName, 'iso');
  c.reset('top');
  assert.equal(c.getView().viewName, 'top');
  assert.ok(camera.position.y > target.y);
  c.focus('a');
  assert.deepEqual(target.toArray(), [2, 1, 3]);
  c.zoom(10000);
  assert.equal(camera.zoom, 180);
  c.zoom(0.00001);
  assert.ok(Math.abs(camera.zoom - 0.4) < 1e-9);
  f.el.clientWidth = 1000;
  c.fit();
  assert.deepEqual(target.toArray(), [2, 1, 3]);
  assert.deepEqual(f.sizes.at(-1), [1000, 600, false]);
  assert.equal(frames.size, 0);
  assert.ok(f.counters().updates >= 4);
});

test('camera motion replacement, gesture cancellation, damping and teardown keep independent slots', () => {
  const f = cameraFixture(false);
  const { controller: c, camera, frames } = f;
  c.fit();
  const initial = camera.zoom;
  c.zoom(2);
  c.zoom(3);
  f.advance(105);
  assert.ok(camera.zoom > initial && camera.zoom < initial * 3);
  c.interactionStart();
  const stopped = camera.zoom;
  f.advance(400);
  assert.equal(camera.zoom, stopped);
  let visual = 0;
  c.animate(
    () => {
      visual++;
    },
    10,
    'visual',
  );
  c.zoom(2);
  c.changed();
  assert.equal(frames.size, 3);
  frames.close();
  f.advance(500);
  assert.equal(visual, 0);
  assert.equal(camera.zoom, stopped);
  c.zoom(2);
  assert.equal(frames.size, 0);
});

test('scene painter prioritizes selected pin, excludes obscured pins, and releases pending timer', () => {
  const camera = new T.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const node = () => ({ style: {}, dataset: {}, tabIndex: -1 });
  const a = node(),
    b = node(),
    c = node();
  const group = new T.Group();
  const anchors = [
    { id: 'a', point: new T.Vector3(), group, warning: true },
    { id: 'b', point: new T.Vector3(), group, warning: false },
    { id: 'c', point: new T.Vector3(20, 0, 0), group, warning: false },
  ];
  const el = { dataset: {} },
    timers = new Map(),
    hidden = [];
  let id = 0;
  const pinEnabled = { current: true };
  const scaleBar = { current: { style: {} } },
    scaleText = { current: {} };
  const painter = createScenePainter({
    renderer: {
      render() {},
      info: { render: { calls: 1, triangles: 2 }, memory: { geometries: 3, textures: 4 } },
    },
    scene: new T.Scene(),
    camera,
    el,
    getEngine: () => ({ anchors }),
    getView: () => ({ viewName: 'iso', viewWidth: 400, viewHeight: 400, half: 5 }),
    scaleBar,
    scaleText,
    selectedRef: { current: 'b' },
    pinRefs: {
      current: new Map([
        ['a', a],
        ['b', b],
        ['c', c],
      ]),
    },
    pinEnabled,
    setHidden: (n) => hidden.push(n),
    setTimer: (fn) => {
      timers.set(++id, fn);
      return id;
    },
    clearTimer: (key) => timers.delete(key),
  });
  painter.paint();
  assert.equal(b.dataset.shown, 'yes');
  assert.equal(b.tabIndex, 0);
  assert.equal(a.dataset.shown, 'no');
  assert.equal(a.tabIndex, -1);
  assert.equal(c.dataset.shown, 'no');
  assert.equal(el.dataset.drawCalls, '1');
  assert.equal(el.dataset.view, 'iso');
  assert.equal(el.dataset.pinOrderSorts, '1');
  assert.equal(el.dataset.pinProjections, '3');
  painter.paint();
  assert.equal(el.dataset.pinOrderSorts, '1');
  assert.equal(scaleBar.current.style.width, '40px');
  assert.equal(scaleText.current.textContent, '1 m');
  assert.equal(timers.size, 1);
  [...timers.values()][0]();
  assert.deepEqual(hidden, [1]);
  pinEnabled.current = false;
  painter.paint();
  assert.equal(b.dataset.shown, 'no');
  assert.equal(el.dataset.pinProjections, '0');
  assert.equal(el.dataset.pinCollisionChecks, '0');
  assert.equal(timers.size, 1);
  painter.close();
  assert.equal(timers.size, 0);
});
