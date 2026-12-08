// Legacy normalized plan coordinates; synthetic fallback only on the known demo dataset.
const roomBounds = [[3,3,30,35],[36,3,28,35],[67,3,30,35],[3,61,30,36],[36,61,28,36],[67,61,30,36]];

export function geometryRooms(floor, rooms) {
  return rooms.map(room => ({
    ...room,
    bounds: Array.isArray(room.bounds) && room.bounds.length === 4
      ? room.bounds
      : floor?.demoDataset === 'simpul-v1'
        ? roomBounds[Number(room.id.match(/-room-(\d+)$/)?.[1])]
        : null,
  })).filter(room => room.bounds);
}

export const pos = record => record.x != null && record.y != null;
export const inLayer = (record, layer) => layer === 'all' || record.system === layer;

// These use legacy percentages, not calibrated physical coordinates.
export function roomAt(rooms, x, y) {
  return rooms.find(r => x >= r.bounds[0] && x <= r.bounds[0] + r.bounds[2] &&
    y >= r.bounds[1] && y <= r.bounds[1] + r.bounds[3]);
}

export function roomRectangle(corner, x, y) {
  return [Math.min(x,corner.x), Math.min(y,corner.y), Math.abs(x-corner.x), Math.abs(y-corner.y)];
}

export function roomArea(bounds, floor) {
  return Math.round(bounds[2]*bounds[3]*(Number(floor.width)||0)*(Number(floor.height)||0)/10000*10)/10;
}
