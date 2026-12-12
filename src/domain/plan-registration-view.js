import { registeredImageGeometry } from './plan-registration.js';
import { floorDimensions } from './floor-coordinates.js';

// Initial renderer contract: the entire reference image must fit inside the
// physical floor. Do not silently clip it differently in 2D and 3D.
export function boundedRegisteredImage(floor, image) {
  const geometry = registeredImageGeometry(floor, image);
  if (!geometry) return null;
  const { width, height } = floorDimensions(floor);
  const epsilon = 1e-8 * Math.max(width, height);
  if (
    geometry.sceneXZ.some(
      ([x, z]) => Math.abs(x) > width / 2 + epsilon || Math.abs(z) > height / 2 + epsilon,
    )
  )
    return null;
  return geometry;
}

export function registrationPairs(values) {
  if (!Array.isArray(values) || values.length !== 3) return null;
  const pairs = Array.from(values, (row) => {
    if (
      !Array.isArray(row) ||
      row.length !== 4 ||
      !Array.from(row).every(
        (value) =>
          typeof value === 'string' &&
          value.trim() !== '' &&
          Number.isFinite(Number(value)) &&
          Number(value) >= 0 &&
          Number(value) <= 100,
      )
    )
      return null;
    return { image: row.slice(0, 2).map(Number), floor: row.slice(2).map(Number) };
  });
  return pairs.every(Boolean) ? pairs : null;
}
