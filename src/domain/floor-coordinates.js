// Coordinates stored by legacy plans are percentages, not pixels or meters.
// Scene X points right, scene Z points down the plan, scene Y points up.
export function floorDimensions(floor) {
  const width = Number(floor?.width);
  const height = Number(floor?.height);
  const valid = (v) =>
    (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) &&
    Number.isFinite(Number(v)) &&
    Number(v) >= 0.01 &&
    Number(v) <= 1e5;
  return valid(floor?.width) && valid(floor?.height) ? { width, height } : null;
}

export function normalizedPoint(point) {
  return (
    Array.isArray(point) &&
    point.length === 2 &&
    [point[0], point[1]].every(
      (v) =>
        (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) &&
        Number.isFinite(Number(v)) &&
        Number(v) >= 0 &&
        Number(v) <= 100,
    )
  );
}

export function centeredMeters(x, y, width, height) {
  return [(Number(x) / 100 - 0.5) * width, (Number(y) / 100 - 0.5) * height];
}

export function containedSize(width, height, imageWidth, imageHeight) {
  if (![width, height, imageWidth, imageHeight].every((v) => Number.isFinite(v) && v > 0))
    return null;
  const scale = Math.min(width / imageWidth, height / imageHeight);
  return [imageWidth * scale, imageHeight * scale];
}

// Two independent distances solve W² and H². The rectangular axes are an
// assumption; two lengths do not establish image registration or rotation.
export function solveAxisDimensions(first, second) {
  const row = (reference) => {
    if (!normalizedPoint(reference?.a) || !normalizedPoint(reference?.b)) return null;
    const distance = reference.distanceM;
    if (
      (typeof distance !== 'number' &&
        !(typeof distance === 'string' && distance.trim() !== '')) ||
      !Number.isFinite(Number(distance)) ||
      Number(distance) < 0.01 ||
      Number(distance) > 1e5
    )
      return null;
    const x = (reference.b[0] - reference.a[0]) / 100;
    const y = (reference.b[1] - reference.a[1]) / 100;
    if (Math.hypot(x, y) < 0.01) return null;
    return [x * x, y * y, Number(distance) ** 2];
  };
  const a = row(first);
  const b = row(second);
  if (!a || !b) return null;
  const determinant = a[0] * b[1] - a[1] * b[0];
  // Relative threshold rejects nearly redundant squared-direction equations.
  if (Math.abs(determinant) < 0.05 * Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1]))
    return null;
  const width = Math.sqrt((a[2] * b[1] - a[1] * b[2]) / determinant);
  const height = Math.sqrt((a[0] * b[2] - a[2] * b[0]) / determinant);
  return floorDimensions({ width, height });
}
