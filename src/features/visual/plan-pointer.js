import { planCoordinate } from '../../domain/floor-frame.js';
export function planPoint(svg, clientX, clientY, frame) {
  const matrix = svg?.getScreenCTM();
  if (!matrix) return null;
  const p = svg.createSVGPoint();
  p.x = clientX;
  p.y = clientY;
  try {
    const q = p.matrixTransform(matrix.inverse());
    return planCoordinate(q.x, q.y, frame);
  } catch {
    return null;
  }
}
