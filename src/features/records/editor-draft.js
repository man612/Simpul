import { equal } from '../../sync-merge.js';
export function sameRecord(a, b) {
  if (a === b) return true;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (a[k] === b[k]) continue;
    if (
      a[k] &&
      b[k] &&
      typeof a[k] === 'object' &&
      typeof b[k] === 'object' &&
      JSON.stringify(a[k]) === JSON.stringify(b[k])
    )
      continue;
    return false;
  }
  return true;
}

// Reopened editors/calibration must not silently replace newer committed data.
export function assertEditorBase(data, record, expectation) {
  const current = data.find((x) => x.id === record.id);
  if (
    expectation.base?.id !== record.id ||
    expectation.base?.kind !== record.kind ||
    (expectation.existing ? !current || !equal(current, expectation.base) : !!current)
  ) {
    throw Object.assign(Error('Data asli berubah. Draf dipertahankan; periksa data terbaru.'), {
      code: 'stale-editor',
    });
  }
}
