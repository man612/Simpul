import * as T from 'three';
import { fitProjection } from '../../../scene-fit.js';

// Owns camera motion, viewport projection and frame slots, not the renderer lifecycle.
export function createSceneCamera({
  camera,
  controls,
  el,
  renderer,
  bounds,
  span,
  maxHeight,
  frames,
  reduced,
  render,
  getAnchors,
  now = () => performance.now(),
}) {
  let aspect = 1,
    half = span,
    viewName = 'iso',
    overview = true,
    viewWidth = 320,
    viewHeight = 320;
  function fit() {
    const width = el.clientWidth || 320,
      height = el.clientHeight || 320;
    viewWidth = width;
    viewHeight = height;
    aspect = width / height;
    const old = half;
    half = fitProjection(camera, bounds, aspect, 1.15);
    camera.left = -half * aspect;
    camera.right = half * aspect;
    camera.top = half;
    camera.bottom = -half;
    if (old && camera.zoom !== 1)
      camera.zoom = Math.max(0.4, Math.min(180, (camera.zoom * half) / old));
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    if (overview) reset(viewName, false);
    else render();
  }
  function changed() {
    render();
    if (controls.enableDamping) frames.schedule('damping', tick);
  }
  function tick() {
    controls.update();
  }
  function stopCamera() {
    frames.cancel('camera');
  }
  function interactionStart() {
    overview = false;
    stopCamera();
  }
  function animate(step, duration = 280, slot = 'camera') {
    if (frames.closed) return;
    frames.cancel(slot);
    if (reduced.matches) {
      step(1);
      render();
      return;
    }
    const start = now();
    const tick = (t) => {
      const u = Math.min(1, (t - start) / Math.max(1, duration)),
        k = 1 - Math.pow(1 - u, 3);
      step(k);
      render();
      if (u < 1) frames.schedule(slot, tick);
    };
    frames.schedule(slot, tick);
  }
  function travel(target, dir, newZoom, animated = true) {
    const from = controls.target.clone(),
      fromPos = camera.position.clone(),
      fromZoom = camera.zoom,
      distance = span * 2.5 + maxHeight;
    const fromDir = fromPos.clone().sub(from).normalize(),
      toDir = dir.clone().normalize(),
      q1 = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), fromDir),
      q2 = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), toDir),
      fromDist = fromPos.distanceTo(from);
    const step = (k) => {
      controls.target.copy(from).lerp(target, k);
      const v = new T.Vector3(0, 0, 1).applyQuaternion(q1.clone().slerp(q2, k));
      camera.position
        .copy(controls.target)
        .addScaledVector(v, T.MathUtils.lerp(fromDist, distance, k));
      camera.zoom = T.MathUtils.lerp(fromZoom, newZoom, k);
      camera.lookAt(controls.target);
      camera.updateProjectionMatrix();
      controls.update();
    };
    if (animated) animate(step, 360);
    else {
      step(1);
      render();
    }
  }
  function reset(name = 'iso', animated = true) {
    overview = true;
    viewName = name;
    const target = bounds.getCenter(new T.Vector3()),
      dir = name === 'top' ? new T.Vector3(0, 1, 0.016) : new T.Vector3(0.85, 1.36, 1.05);
    const probe = camera.clone();
    probe.position.copy(target).addScaledVector(dir, span * 2);
    probe.lookAt(target);
    probe.updateMatrixWorld(true);
    const needed = fitProjection(probe, bounds, aspect, 1.15);
    travel(target, dir, Math.max(0.4, Math.min(180, half / needed)), animated);
  }
  function focus(id) {
    overview = false;
    const a = getAnchors()?.find((x) => x.id === id);
    if (!a) return;
    const target = a.center.clone().add(a.group.position);
    const dir = camera.position.clone().sub(controls.target).normalize(),
      radius = Math.max(0.12, a.meters * 1.25),
      desired = Math.max(0.4, Math.min(180, half / Math.max(radius, radius / aspect)));
    travel(target, dir, desired);
  }
  function zoom(mult) {
    overview = false;
    const a = camera.zoom,
      b = Math.max(0.4, Math.min(180, a * mult));
    animate((k) => {
      camera.zoom = T.MathUtils.lerp(a, b, k);
      camera.updateProjectionMatrix();
      controls.update();
    }, 210);
  }
  return {
    fit,
    changed,
    interactionStart,
    reset,
    focus,
    zoom,
    animate,
    getView: () => ({ viewName, viewWidth, viewHeight, half }),
  };
}
