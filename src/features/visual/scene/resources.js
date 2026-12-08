// Resource ownership is explicit. A Three.js clone can share geometry/materials
// with its source, so removing an Object3D alone is not a disposal boundary.
export function isChild(object, parent) {
  while (object) {
    if (object === parent) return true;
    object = object.parent;
  }
  return false;
}

function collect(roots) {
  const resources = new Set();
  for (const root of roots) {
    root.traverse(object => {
      if (object.geometry) resources.add(object.geometry);
      if (object.skeleton) resources.add(object.skeleton);
      const materials = Array.isArray(object.material)
        ? object.material
        : object.material ? [object.material] : [];
      for (const material of materials) {
        resources.add(material);
        // Includes normal/roughness/metalness/emissive/extension texture slots,
        // not just map. No recursive traversal of arbitrary userData/uniforms.
        for (const value of Object.values(material)) {
          if (value?.isTexture) resources.add(value);
        }
      }
    });
  }
  return resources;
}

export function disposeRoots(roots, retainedRoots = []) {
  const retained = collect(retainedRoots);
  let count = 0;
  for (const resource of collect(roots)) {
    if (!retained.has(resource)) {
      resource.dispose();
      count++;
    }
  }
  return count;
}

export function dispose(group) {
  return disposeRoots([group]);
}

// Each loader invocation is owned by a single build. Keep all imported scenes
// for cleanup, including non-default scenes sharing resources with the default.
export function importedRoots(gltf) {
  return [...new Set([gltf.scene, ...(gltf.scenes || [])].filter(Boolean))];
}

export function retainImported(engine, gltf) {
  for (const root of importedRoots(gltf)) engine.importedRoots.add(root);
}

// Cache templates live for the renderer lifetime, but unused types are pruned
// after each complete build. Shared clones are never individually disposed.
export function createEquipmentCache(factory) {
  const entries = new Map();
  const used = new Set();
  return {
    beginBuild() { used.clear(); },
    clone(key) {
      if (!entries.has(key)) entries.set(key, factory(key));
      used.add(key);
      return entries.get(key).clone(true);
    },
    roots() { return [...entries.values()]; },
    prune() {
      const removed = [];
      for (const [key, root] of entries) {
        if (!used.has(key)) {
          removed.push(root);
          entries.delete(key);
        }
      }
      return disposeRoots(removed, this.roots());
    },
    clear() { entries.clear(); used.clear(); },
    get size() { return entries.size; },
  };
}

export function releaseSceneContents(engine, final = false) {
  const templates = engine.equipmentCache.roots();
  const roots = [engine.root, ...engine.importedRoots];
  if (final) roots.push(...templates);
  const count = disposeRoots(roots, final ? [] : templates);
  engine.root.clear();
  engine.importedRoots.clear();
  engine.objects = [];
  engine.anchors = [];
  engine.deviceGroups.clear();
  engine.guides?.clear();
  engine.wallGroup = null;
  engine.routeGroup = null;
  if (final) {
    engine.equipmentCache.clear();
    engine.sceneInputs = null;
  }
  return count;
}
