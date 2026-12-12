import { floorDimensions, normalizedPoint } from './floor-coordinates.js';

// Existing field geometry rules. Coordinates are percentages of the floor;
// height and physical distance are meters. Estimates are not surveyed data.
export const validNum = (n, min, max) =>
  n !== null &&
  n !== undefined &&
  String(n).trim() !== '' &&
  Number.isFinite(Number(n)) &&
  Number(n) >= min &&
  Number(n) <= max;

export function routeLength(c, a, b, f) {
  if (
    !a ||
    !b ||
    !f ||
    !floorDimensions(f) ||
    !normalizedPoint([a.x, a.y]) ||
    !normalizedPoint([b.x, b.y]) ||
    (a.floorId && b.floorId && a.floorId !== b.floorId) ||
    (f.id && [a.floorId, b.floorId].some((id) => id && id !== f.id))
  ) {
    return null;
  }
  const route =
    c.route3d ??
    (Array.isArray(c.route) ? c.route.map((p) => (Array.isArray(p) ? [...p, 0] : p)) : []);
  if (!Array.isArray(route)) return null;
  const points = [[a.x, a.y, Number(a.height || 0)], ...route, [b.x, b.y, Number(b.height || 0)]];
  if (
    points.some(
      (p) =>
        !Array.isArray(p) ||
        p.length !== 3 ||
        !normalizedPoint([p[0], p[1]]) ||
        !validNum(p[2], 0, 100),
    )
  ) {
    return null;
  }
  return points
    .slice(1)
    .reduce(
      (s, p, i) =>
        s +
        Math.hypot(
          ((p[0] - points[i][0]) * f.width) / 100,
          ((p[1] - points[i][1]) * f.height) / 100,
          p[2] - points[i][2],
        ),
      0,
    );
}

export function coverage(d, f, walls = []) {
  if (
    !d ||
    !f ||
    d.role !== 'Kamera' ||
    !normalizedPoint([d.x, d.y]) ||
    !validNum(d.fov, 0.1, 179) ||
    !validNum(d.coverageDistance, 0.1, 1000) ||
    !validNum(d.heading, 0, 360) ||
    !floorDimensions(f)
  ) {
    return [];
  }
  const x = (d.x * f.width) / 100;
  const y = (d.y * f.height) / 100;
  const pts = [[d.x, d.y]];
  const segments = walls
    .filter((w) => normalizedPoint(w?.a) && normalizedPoint(w?.b))
    .map((w) => [
      [(w.a[0] * f.width) / 100, (w.a[1] * f.height) / 100],
      [(w.b[0] * f.width) / 100, (w.b[1] * f.height) / 100],
    ]);
  for (let i = 0; i <= 40; i++) {
    const angle =
      ((Number(d.heading) - 90 - Number(d.fov) / 2 + (i * Number(d.fov)) / 40) * Math.PI) / 180;
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    let dist = Number(d.coverageDistance);
    for (const [a, b] of segments) {
      const sx = b[0] - a[0],
        sy = b[1] - a[1];
      const den = dx * sy - dy * sx;
      if (Math.abs(den) < 1e-8) continue;
      const qx = a[0] - x,
        qy = a[1] - y;
      const t = (qx * sy - qy * sx) / den;
      const u = (qx * dy - qy * dx) / den;
      if (t > 0.001 && u >= 0 && u <= 1) dist = Math.min(dist, t);
    }
    pts.push([
      Math.max(0, Math.min(100, ((x + dx * dist) / f.width) * 100)),
      Math.max(0, Math.min(100, ((y + dy * dist) / f.height) * 100)),
    ]);
  }
  return pts;
}
