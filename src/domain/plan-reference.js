import { floorFrame } from './floor-frame.js';

export const imageRevisionLimit = 3_000_000;
export const hasPlanImage = (value) => value != null && value !== '';
export const isImageRevision = (value) =>
  typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value);

// Hash the exact embedded image URI, including its media type and encoding.
// A remote URL identifies a locator, not immutable image content. Never fetch it.
export async function imageRevision(value) {
  if (!hasPlanImage(value)) return 'none';
  if (
    typeof value !== 'string' ||
    value.length > imageRevisionLimit ||
    !value.startsWith('data:image/') ||
    value.indexOf(',') < 0
  )
    return 'unverified';
  try {
    const bytes = new TextEncoder().encode(value);
    const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
    const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return 'sha256:' + hex;
  } catch {
    return 'unverified';
  }
}

export async function capturePlanReference(floor) {
  const { w, h } = floorFrame(floor);
  return {
    version: 1,
    revision: await imageRevision(floor?.background),
    projection: 'contain',
    ratio: w / h,
  };
}

// A matching source and projection are necessary, never proof of registration.
// The numeric floor dimensions and old point coordinates are not rewritten.
export function planReferenceState(floor, revision, legacy = false) {
  const image = hasPlanImage(floor?.background);
  const source = floor?.planScale?.referenceSource;
  if (image && legacy) return 'legacy-projection';
  if (!source) return image ? 'unbound' : 'none';
  if (source.version !== 1 || source.projection !== 'contain') return 'unverified';
  if (source.revision === 'none') return image ? 'changed' : 'none';
  if (!isImageRevision(source.revision)) return 'unverified';
  if (!image) return 'changed';
  if (revision === 'pending') return 'pending';
  if (!isImageRevision(revision)) return 'unverified';
  if (source.revision !== revision) return 'changed';
  if (!Number.isFinite(source.ratio) || source.ratio <= 0) return 'unverified';
  const { w, h } = floorFrame(floor);
  if (Math.abs(w / h - source.ratio) > 1e-8 * source.ratio) return 'projection-changed';
  return 'same-image';
}

const notices = {
  'legacy-projection': 'Pemetaan lama terentang; bukan acuan kalibrasi.',
  unbound: 'Gambar belum terikat revisi kalibrasi atau terdaftar terhadap titik.',
  unverified: 'Revisi gambar belum dapat diverifikasi. Periksa ulang acuan.',
  changed: 'Gambar berubah sejak kalibrasi. Periksa ulang titik dan skala.',
  pending: 'Memeriksa revisi gambar…',
  'projection-changed': 'Rasio bidang berubah sejak kalibrasi gambar. Periksa ulang keselarasan.',
  'same-image': 'Revisi gambar sama, tetapi gambar belum terdaftar terhadap posisi titik.',
};

export function planReferenceNotice(state) {
  return notices[state] || '';
}
