import * as T from 'three';
import { containedSize } from '../../../domain/floor-coordinates.js';
import { boundedRegisteredImage } from '../../../domain/plan-registration-view.js';
import { readPlanImage } from '../plan-image.js';

// Source corners are TL, TR, BR, BL, in floor X/Z coordinates. TextureLoader
// uses an HTML image with flipY=true. Winding faces positive world Y.
export function registeredFloorGeometry(corners) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      corners.flatMap(([x, z]) => [x, 0, z]),
      3,
    ),
  );
  geometry.setAttribute('uv', new T.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export async function applyFloorTexture({ floor, plane, texture, width, height, current, report }) {
  if (!current()) {
    texture.dispose();
    return;
  }
  const imageWidth = texture.image?.naturalWidth ?? texture.image?.width;
  const imageHeight = texture.image?.naturalHeight ?? texture.image?.height;
  const size = containedSize(width, height, imageWidth, imageHeight);
  if (!size) {
    texture.dispose();
    report('unavailable');
    return;
  }
  // Verify the very same embedded URI and the dimensions of the loaded texture,
  // avoiding a second image decode. A failed digest can only select contain.
  const image = floor.planRegistration
    ? await readPlanImage(floor.background, async () => ({
        width: imageWidth,
        height: imageHeight,
      }))
    : null;
  if (!current()) {
    texture.dispose();
    return;
  }
  const registration = image ? boundedRegisteredImage(floor, image) : null;
  if (registration) {
    const previous = plane.geometry;
    plane.geometry = registeredFloorGeometry(registration.sceneXZ);
    plane.rotation.set(0, 0, 0);
    plane.scale.set(1, 1, 1);
    previous.dispose();
  } else {
    plane.scale.set(size[0] / width, size[1] / height, 1);
  }
  texture.colorSpace = T.SRGBColorSpace;
  plane.material.map = texture;
  plane.material.color.set('#ffffff');
  plane.material.needsUpdate = true;
  report(registration ? 'registered' : floor.planRegistration ? 'stale' : 'contain', plane);
}

// The build owns the plane and texture; a later epoch owns neither.
export function loadFloorTexture({ floor, plane, engine, host, isCurrent, onStatus }) {
  const epoch = engine.epoch;
  const current = () => isCurrent(engine) && engine.epoch === epoch && plane.parent === engine.root;
  const report = (status, mesh, repaint = true) => {
    if (!current()) return;
    host.dataset.planImageStatus = status;
    delete host.dataset.planImageCorners;
    if (status === 'registered') {
      const positions = mesh.geometry.getAttribute('position');
      host.dataset.planImageCorners = JSON.stringify(
        Array.from({ length: positions.count }, (_, i) => [positions.getX(i), positions.getZ(i)]),
      );
    }
    if (floor.planRegistration) onStatus?.(status);
    if (repaint) engine.render();
  };
  report(
    floor.background ? 'pending' : floor.planRegistration ? 'stale' : 'none',
    undefined,
    false,
  );
  if (!floor.background) return;
  new T.TextureLoader().load(
    floor.background,
    (texture) => {
      void applyFloorTexture({
        floor,
        plane,
        texture,
        width: engine.w,
        height: engine.h,
        current,
        report,
      });
    },
    undefined,
    () => report('unavailable'),
  );
}
