import { validNum } from './geometry.js';
import { floorDimensions, normalizedPoint, solveAxisDimensions } from './floor-coordinates.js';

// Retain normalized legacy coordinates; only the projection changes.
export function floorFrame(floor) {
  const dimensions = floorDimensions(floor);
  const known = dimensions !== null;
  const { width, height } = dimensions ?? { width: 1000, height: 700 };
  const scale = 1000 / Math.max(width, height);
  const w = width * scale,
    h = height * scale;
  return { w, h, sx: w / 100, sy: h / 100, known };
}
export function planCoordinate(x, y, frame) {
  // Inverse SVG transforms and floating-point multiplication may differ at an exact edge.
  const epsilon = 1e-7;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    x < -epsilon ||
    y < -epsilon ||
    x > frame.w + epsilon ||
    y > frame.h + epsilon
  )
    return null;
  return [Math.max(0, Math.min(100, x / frame.sx)), Math.max(0, Math.min(100, y / frame.sy))];
}
export function horizontalDistance(points, floor) {
  if (
    !floorFrame(floor).known ||
    !Array.isArray(points) ||
    points.some((p) => !normalizedPoint(p))
  )
    return null;
  return points
    .slice(1)
    .reduce(
      (sum, p, i) =>
        sum +
        Math.hypot(
          ((p[0] - points[i][0]) * Number(floor.width)) / 100,
          ((p[1] - points[i][1]) * Number(floor.height)) / 100,
        ),
      0,
    );
}
export function horizontalRoute(cable) {
  const route = Array.isArray(cable.route3d)
    ? cable.route3d.map((p) => (Array.isArray(p) ? p.slice(0, 2) : null))
    : cable.route || [];
  return Array.isArray(route) && route.every(normalizedPoint) ? route : [];
}
export function scaleState(floor) {
  if (!floorFrame(floor).known) return 'unknown';
  const scale = floor.planScale;
  if (scale?.method === 'two-distance-axes') {
    const solved = solveAxisDimensions(scale.first, scale.second);
    if (
      solved &&
      scale.width === Number(floor.width) &&
      scale.height === Number(floor.height) &&
      Math.abs(solved.width - scale.width) <= 1e-8 * solved.width &&
      Math.abs(solved.height - scale.height) <= 1e-8 * solved.height
    )
      return 'axis-reference';
    return 'unverified';
  }
  if (
    scale?.method === 'two-point-uniform' &&
    scale.width === Number(floor.width) &&
    scale.height === Number(floor.height) &&
    validNum(scale.distanceM, 0.01, 1e5) &&
    normalizedPoint(scale.a) &&
    normalizedPoint(scale.b) &&
    Math.abs(horizontalDistance([scale.a, scale.b], floor) - scale.distanceM) <=
      1e-8 * Number(scale.distanceM)
  )
    return 'reference';
  return 'unverified';
}
// One known distance establishes one uniform multiplier; the existing
// width/height ratio is an assumption, not a second measured dimension.
export function calibrateFloor(floor, a, b, distanceM) {
  const prior = horizontalDistance([a, b], floor);
  if (prior === null || prior < 0.001 || !validNum(distanceM, 0.01, 1e5)) return null;
  const factor = Number(distanceM) / prior;
  const width = Number(floor.width) * factor,
    height = Number(floor.height) * factor;
  if (!validNum(width, 0.01, 1e5) || !validNum(height, 0.01, 1e5)) return null;
  return {
    ...floor,
    width,
    height,
    planScale: {
      method: 'two-point-uniform',
      a: [...a],
      b: [...b],
      distanceM: Number(distanceM),
      width,
      height,
      priorWidth: Number(floor.width),
      priorHeight: Number(floor.height),
    },
  };
}

export function calibrateFloorAxes(floor, first, second) {
  if (!floor || floor.kind !== 'floor') return null;
  const dimensions = solveAxisDimensions(first, second);
  if (!dimensions) return null;
  const copy = ({ a, b, distanceM }) => ({
    a: a.map(Number),
    b: b.map(Number),
    distanceM: Number(distanceM),
  });
  return {
    ...floor,
    ...dimensions,
    planScale: {
      method: 'two-distance-axes',
      first: copy(first),
      second: copy(second),
      ...dimensions,
      priorWidth: floor.width ?? null,
      priorHeight: floor.height ?? null,
    },
  };
}
