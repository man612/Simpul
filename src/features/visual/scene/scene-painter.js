import * as T from 'three';
import { createPinOccupancy } from './pin-occupancy.js';
import { createAnchorOrder } from './anchor-order.js';

// Paint the existing renderer and projected DOM overlay; own the hidden-count timer.
export function createScenePainter({
  renderer,
  scene,
  camera,
  el,
  getEngine,
  getView,
  scaleBar,
  scaleText,
  selectedRef,
  pinRefs,
  pinEnabled,
  setHidden,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
}) {
  const screen = new T.Vector3();
  const order = createAnchorOrder();
  let hiddenTimer = 0,
    lastHidden = -1;
  function paint() {
    renderer.render(scene, camera);
    el.dataset.drawCalls = String(renderer.info.render.calls);
    el.dataset.triangles = String(renderer.info.render.triangles);
    el.dataset.geometryCount = String(renderer.info.memory.geometries);
    el.dataset.textureCount = String(renderer.info.memory.textures);
    el.dataset.zoom = camera.zoom.toFixed(3);
    const { viewName, viewWidth, viewHeight, half } = getView();
    el.dataset.view = viewName;
    const e = getEngine();
    if (!e) return;
    const width = viewWidth,
      height = viewHeight,
      occupied = createPinOccupancy();
    const pxPerMeter = (height * camera.zoom) / (2 * half);
    const nice = [
      0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500,
    ];
    const unit = nice.filter((n) => n * pxPerMeter <= 76).at(-1) || 0.001;
    if (scaleBar.current) {
      const v = Math.round(unit * pxPerMeter) + 'px';
      if (scaleBar.current.style.width !== v) scaleBar.current.style.width = v;
    }
    if (scaleText.current) {
      const label =
        unit < 0.01
          ? Math.round(unit * 1000) + ' mm'
          : unit < 1
            ? Math.round(unit * 100) + ' cm'
            : unit + ' m';
      if (scaleText.current.textContent !== label) scaleText.current.textContent = label;
    }
    let hiddenCount = 0;
    let projections = 0;
    const enabled = pinEnabled.current;
    const selected = selectedRef.current;
    if (!enabled) order.clear();
    const anchors = enabled ? order.get(e.anchors, selected) : e.anchors;
    for (const a of anchors) {
      const node = pinRefs.current.get(a.id);
      if (!node) continue;
      if (!enabled || !a.group.visible) {
        if (node.dataset.shown !== 'no') {
          node.dataset.shown = 'no';
          node.style.pointerEvents = 'none';
          node.tabIndex = -1;
        }
        continue;
      }
      projections++;
      screen.copy(a.point).add(a.group.position).project(camera);
      const x = ((screen.x + 1) * width) / 2,
        y = ((1 - screen.y) * height) / 2;
      const inBounds =
        screen.z >= -1 && screen.z <= 1 && x > 20 && x < width - 20 && y > 36 && y < height - 36;
      const show = inBounds && (!occupied.collides(x, y) || a.id === selected);
      if (show) {
        const transform =
          'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translate(-50%,-50%)';
        if (node.style.transform !== transform) node.style.transform = transform;
      }
      if (node.dataset.shown !== (show ? 'yes' : 'no')) {
        node.dataset.shown = show ? 'yes' : 'no';
        node.style.pointerEvents = show ? 'auto' : 'none';
        node.tabIndex = show ? 0 : -1;
      }
      if (show) occupied.add(x, y);
      else if (inBounds) hiddenCount++;
    }
    el.dataset.pinCollisionChecks = String(occupied.checks);
    el.dataset.pinOrderSorts = String(order.sorts);
    el.dataset.pinProjections = String(projections);
    if (hiddenCount !== lastHidden) {
      lastHidden = hiddenCount;
      clearTimer(hiddenTimer);
      hiddenTimer = setTimer(() => setHidden(lastHidden), 130);
    }
  }
  return {
    paint,
    close() {
      clearTimer(hiddenTimer);
      order.clear();
    },
  };
}
