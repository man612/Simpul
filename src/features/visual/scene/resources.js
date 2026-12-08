// Dispose only resources owned by the supplied group. Shared references are
// deduplicated per traversal; callers must not dispose still-live shared models.
export function isChild(object, parent) {
  while (object) {
    if (object === parent) return true;
    object = object.parent;
  }
  return false;
}

export function dispose(group) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  group.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : object.material ? [object.material] : []) {
      materials.add(material);
      if (material.map) textures.add(material.map);
    }
  });
  geometries.forEach(resource => resource.dispose());
  materials.forEach(resource => resource.dispose());
  textures.forEach(resource => resource.dispose());
}
