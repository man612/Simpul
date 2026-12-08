// Screen-space broad phase for the existing strict Euclidean pin collision rule.
// A collision closer than one cell width can only occur in adjacent cells.
export function createPinOccupancy(distance = 42) {
  const cells = new Map();
  const key = (x, y) => x + ':' + y;
  const cell = value => Math.floor(value / distance);
  let checks = 0;

  return {
    collides(x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      const cx = cell(x), cy = cell(y);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const point of cells.get(key(cx + dx, cy + dy)) || []) {
            checks++;
            if (Math.hypot(point.x - x, point.y - y) < distance) return true;
          }
        }
      }
      return false;
    },
    add(x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const id = key(cell(x), cell(y));
      if (!cells.has(id)) cells.set(id, []);
      cells.get(id).push({ x, y });
    },
    get checks() { return checks; },
  };
}
