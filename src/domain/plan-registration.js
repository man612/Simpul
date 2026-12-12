import { floorDimensions, normalizedPoint } from './floor-coordinates.js';
import { floorFrame } from './floor-frame.js';
import { imageRevisionLimit, isImageRevision } from './plan-reference.js';

const validImageSize = (n) => Number.isInteger(n) && n > 0 && n <= 32768;
const validPoint = (point) => normalizedPoint(point) && point.every(Number.isFinite);
const scaledPoint = (point, width, height) => [(point[0] * width) / 100, (point[1] * height) / 100];
const delta = (a, b) => [b[0] - a[0], b[1] - a[1]];
const length = (v) => Math.hypot(...v);
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const embedded = (value) =>
  typeof value === 'string' &&
  value.length <= imageRevisionLimit &&
  value.startsWith('data:image/') &&
  value.includes(',');

// Matrix maps intrinsic image pixels to meters, both with top-left origin.
function project(matrix, x, y) {
  const [a, b, c, d, e, f] = matrix;
  return [a * x + c * y + e, b * x + d * y + f];
}

// Two pairs determine a non-reflecting similarity transform. The third pair
// independently checks the result; it never influences the fitted transform.
export function solvePlanRegistration(floor, image, pairs, toleranceM) {
  const dimensions = floorDimensions(floor);
  if (!dimensions || !validImageSize(image?.width) || !validImageSize(image?.height)) return null;
  if (!Number.isFinite(toleranceM) || toleranceM < 0.001 || toleranceM > 1) return null;
  if (!Array.isArray(pairs) || pairs.length !== 3) return null;
  const points = Array.from(pairs);
  if (!points.every((p) => validPoint(p?.image) && validPoint(p?.floor))) return null;
  const { width, height } = dimensions;
  const source = points.map((p) => scaledPoint(p.image, image.width, image.height));
  const target = points.map((p) => scaledPoint(p.floor, width, height));
  const u = delta(source[0], source[1]);
  const v = delta(target[0], target[1]);
  const check = delta(source[0], source[2]);
  const targetCheck = delta(target[0], target[2]);
  const baseline = length(u);
  const targetBaseline = length(v);
  // Rehearsal conditioning limits, not survey accuracy standards.
  if (baseline < Math.hypot(image.width, image.height) * 0.01) return null;
  if (targetBaseline < Math.hypot(width, height) * 0.01) return null;
  if (Math.abs(cross(u, check)) < 0.05 * baseline ** 2) return null;
  if (Math.abs(cross(v, targetCheck)) < 0.05 * targetBaseline ** 2) return null;
  if (Math.sign(cross(u, check)) !== Math.sign(cross(v, targetCheck))) return null;
  const denominator = baseline ** 2;
  const a = (u[0] * v[0] + u[1] * v[1]) / denominator;
  const b = cross(u, v) / denominator;
  const [x, y] = source[0];
  const [tx, ty] = target[0];
  const matrix = [a, b, -b, a, tx - a * x + b * y, ty - b * x - a * y];
  const residualM = length(delta(project(matrix, ...source[2]), target[2]));
  if (!Number.isFinite(residualM) || residualM > toleranceM) return null;
  return { matrix, residualM, metersPerPixel: Math.hypot(a, b) };
}

// Keep evidence, not cached coefficients. The caller must independently
// digest the current embedded URI and decode its intrinsic image dimensions.
export function createPlanRegistration(floor, image, pairs, toleranceM) {
  if (floor?.kind !== 'floor' || typeof floor.id !== 'string' || !floor.id) return null;
  if (!embedded(floor.background) || !isImageRevision(image?.revision)) return null;
  if (!solvePlanRegistration(floor, image, pairs, toleranceM)) return null;
  return {
    version: 1,
    method: 'similarity-with-check',
    floorId: floor.id,
    ...floorDimensions(floor),
    image: { revision: image.revision, width: image.width, height: image.height },
    toleranceM,
    pairs: pairs.map((p) => ({ image: [...p.image], floor: [...p.floor] })),
  };
}

export function resolvePlanRegistration(floor, image) {
  const evidence = floor?.planRegistration;
  const dimensions = floorDimensions(floor);
  if (!dimensions || !evidence || floor.kind !== 'floor' || !floor.id) return null;
  if (evidence.version !== 1 || evidence.method !== 'similarity-with-check') return null;
  if (evidence.floorId !== floor.id || !embedded(floor.background)) return null;
  if (evidence.width !== dimensions.width || evidence.height !== dimensions.height) return null;
  if (!isImageRevision(image?.revision) || evidence.image?.revision !== image.revision) return null;
  if (evidence.image.width !== image.width || evidence.image.height !== image.height) return null;
  return solvePlanRegistration(floor, image, evidence.pairs, evidence.toleranceM);
}

// The same transform can drive an SVG image and a 3D X/Z plane. Renderers
// must not use it until the source revision and dimensions have been verified.
export function registeredImageGeometry(floor, image) {
  const solved = resolvePlanRegistration(floor, image);
  if (!solved) return null;
  const { width, height } = floorDimensions(floor);
  const frame = floorFrame(floor);
  const factor = frame.w / width;
  const corners = [
    [0, 0],
    [image.width, 0],
    [image.width, image.height],
    [0, image.height],
  ];
  return {
    svgMatrix: solved.matrix.map((v) => v * factor),
    sceneXZ: corners.map((p) => {
      const [x, y] = project(solved.matrix, ...p);
      return [x - width / 2, y - height / 2];
    }),
    residualM: solved.residualM,
  };
}
