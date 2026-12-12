import { floorDimensions, normalizedPoint } from './floor-coordinates.js';
import { horizontalDistance } from './floor-frame.js';
import { routeLength } from './geometry.js';

const numeric = (value, max = Infinity) =>
  (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) &&
  Number.isFinite(Number(value)) &&
  Number(value) >= 0 &&
  Number(value) <= max;

function inputs(cable, a, b, floor, method) {
  const dimensions = floorDimensions(floor);
  if (
    !dimensions ||
    floor?.kind !== 'floor' ||
    !floor.id ||
    cable?.kind !== 'cable' ||
    !a ||
    !b ||
    a.kind !== 'device' ||
    b.kind !== 'device' ||
    a.id !== cable.from ||
    b.id !== cable.to ||
    a.id === b.id ||
    a.floorId !== floor.id ||
    b.floorId !== floor.id ||
    !normalizedPoint([a.x, a.y]) ||
    !normalizedPoint([b.x, b.y])
  )
    return null;
  const spatial = method === 'route-3d';
  if (!spatial && method !== 'horizontal') return null;
  const route = spatial ? cable.route3d : cable.route;
  if (!Array.isArray(route) || (!spatial && cable.route3d != null)) return null;
  const points = Array.from(route, (p) =>
    Array.isArray(p) &&
    p.length === (spatial ? 3 : 2) &&
    normalizedPoint(p.slice(0, 2)) &&
    (!spatial || numeric(p[2], 100))
      ? p.map(Number)
      : null,
  );
  if (points.some((p) => !p)) return null;
  const endpoint = (d) => {
    const xy = [Number(d.x), Number(d.y)];
    if (!spatial) return [d.id, xy];
    const unknown = d.height == null || d.height === '';
    if (!unknown && !numeric(d.height, 100)) return null;
    return [d.id, [...xy, unknown ? 0 : Number(d.height)], unknown];
  };
  const endpoints = [endpoint(a), endpoint(b)];
  if (endpoints.some((p) => !p)) return null;
  const length = spatial
    ? routeLength({ ...cable, route3d: points }, a, b, floor)
    : horizontalDistance([endpoints[0][1], ...points, endpoints[1][1]], floor);
  if (!numeric(length)) return null;
  return {
    version: 1,
    method,
    floorId: floor.id,
    dimensions: [dimensions.width, dimensions.height],
    endpoints,
    points,
    estimateM: Math.round(length * 100) / 100,
  };
}

// Keep corrupt persisted routes visible as invalid rather than crashing or
// silently converting malformed values to a new empty route.
export function routeEditorPoints(cable) {
  const spatial = cable.route3d != null;
  const route = spatial ? cable.route3d : cable.route ?? [];
  if (!Array.isArray(route)) return null;
  const points = Array.from(route, (p) =>
    Array.isArray(p) && p.length === (spatial ? 3 : 2)
      ? spatial
        ? [...p]
        : [...p, 0]
      : null,
  );
  return points.every(Boolean) ? points : null;
}

// Record the numeric basis, not a claim that the floor or installed cable was surveyed.
export function captureCableEstimate(cable, a, b, floor, method) {
  const basis = inputs(cable, a, b, floor, method);
  return basis ? { ...cable, estimate: basis.estimateM, estimateBasis: basis } : null;
}

export function cableEstimateState(cable, a, b, floor) {
  if (!numeric(cable?.estimate)) return 'unknown';
  const old = cable.estimateBasis;
  if (old == null) return 'unbound';
  if (old.version !== 1) return 'review';
  const current = inputs(cable, a, b, floor, old.method);
  if (!current) return 'review';
  // Fixed primitive arrays compare independently of database object key order.
  // Check both the captured inputs and the stored result, including manual edits.
  const same = ['dimensions', 'endpoints', 'points'].every(
    (key) => JSON.stringify(old[key]) === JSON.stringify(current[key]),
  );
  return same &&
    old.floorId === current.floorId &&
    old.estimateM === current.estimateM &&
    Number(cable.estimate) === current.estimateM
    ? 'current'
    : 'review';
}

export function cableEstimateNotice(cable, a, b, floor) {
  const state = cableEstimateState(cable, a, b, floor);
  if (state === 'unknown') return 'Estimasi panjang belum diketahui.';
  if (state === 'unbound') return 'Estimasi lama atau manual · dasar hitung belum tercatat.';
  if (state === 'review')
    return 'Estimasi lama perlu diperiksa · dasar hitung berubah atau tidak valid.';
  if (cable.estimateBasis.method === 'horizontal')
    return 'Estimasi sesuai data saat ini · horizontal saja, bukan hasil pengukuran.';
  return cable.estimateBasis.endpoints.some((p) => p[2])
    ? 'Estimasi sesuai data saat ini · tinggi ujung belum diketahui, diasumsikan 0 m.'
    : 'Estimasi sesuai data saat ini · jalur 3D, bukan hasil pengukuran.';
}

export function estimateContext(cable, byId) {
  const a = byId(cable.from);
  const b = byId(cable.to);
  return [a, b, a?.floorId ? byId(a.floorId) : null];
}

export function cableEstimateSummary(cables, byId) {
  const counts = { current: 0, review: 0, unbound: 0, unknown: 0 };
  for (const cable of cables) counts[cableEstimateState(cable, ...estimateContext(cable, byId))]++;
  return counts;
}
