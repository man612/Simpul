import * as T from 'three';

// Interaction lifetime belongs to the existing scene effect; no extra listeners.
export function createPointerInteraction({
  renderer,
  camera,
  engine,
  dragMode,
  selectRef,
  moveRef,
  render,
  w,
  h,
  getOwnEngine,
}) {
  const ray = new T.Raycaster(),
    mouse = new T.Vector2();
  let start = null,
    moving = null;
  function rayAt(e) {
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
  }
  function startPinMove(id, e) {
    const g = engine.current?.deviceGroups.get(id),
      p = new T.Vector3();
    rayAt(e);
    if (g && ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), p)) {
      moving = { id, g, origin: p.clone(), base: g.position.clone(), data: g.userData };
      start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    }
  }
  function down(e) {
    start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    if (dragMode.current) {
      rayAt(e);
      const hit = ray
        .intersectObjects(engine.current?.objects || [], true)
        .find(
          (x) =>
            x.object.userData.id && engine.current?.deviceGroups.get(x.object.userData.id)?.visible,
        );
      if (hit) {
        const id = hit.object.userData.id,
          g = engine.current?.deviceGroups.get(id),
          p = new T.Vector3();
        if (g && ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), p)) {
          moving = { id, g, origin: p.clone(), base: g.position.clone(), data: g.userData };
          try {
            renderer.domElement.setPointerCapture(e.pointerId);
          } catch {}
        }
      }
    }
  }
  function dragMove(e) {
    if (!moving) return;
    rayAt(e);
    const p = new T.Vector3();
    if (!ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), p)) return;
    const delta = p.sub(moving.origin);
    moving.g.position.copy(moving.base).add(delta);
    render();
  }
  function cancel() {
    if (moving) {
      moving.g.position.copy(moving.base);
      moving = null;
      render();
    }
    start = null;
  }
  function up(e) {
    if (moving) {
      dragMove(e);
      const d = moving,
        dx = d.g.position.x - d.base.x,
        dz = d.g.position.z - d.base.z,
        x = Number(d.data.x) + (dx / w) * 100,
        y = Number(d.data.y) + (dz / h) * 100;
      moving = null;
      start = null;
      if (Math.hypot(dx, dz) < 0.005) {
        selectRef.current(d.id);
        return;
      }
      if (x >= 0 && x <= 100 && y >= 0 && y <= 100) {
        Promise.resolve(moveRef.current?.(d.id, x, y))
          .then(() => {
            if (engine.current === getOwnEngine()) selectRef.current(d.id);
          })
          .catch(() => {
            if (
              engine.current === getOwnEngine() &&
              getOwnEngine().deviceGroups.get(d.id) === d.g
            ) {
              d.g.position.copy(d.base);
              render();
            }
          });
      } else {
        d.g.position.copy(d.base);
        render();
      }
      return;
    }
    if (
      !start ||
      start.id !== e.pointerId ||
      Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8 ||
      performance.now() - start.t > 550
    ) {
      start = null;
      return;
    }
    start = null;
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray
      .intersectObjects(engine.current?.objects || [], true)
      .find(
        (x) =>
          x.object.userData.id && engine.current?.deviceGroups.get(x.object.userData.id)?.visible,
      );
    if (hit) selectRef.current(hit.object.userData.id);
  }
  return { startPinMove, down, dragMove, cancel, up };
}
