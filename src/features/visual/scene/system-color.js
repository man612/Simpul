import { systemDefinitions } from '../../../domain/records/schema.js';

// One palette for both DOM pins and Three.js cable materials.
export function systemColor(system) {
  return systemDefinitions.find(([id]) => id === system)?.[2] || '#747b84';
}
