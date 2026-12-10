export function sameRecord(a, b) {
  if (a === b) return true;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (a[k] === b[k]) continue;
    if (
      a[k] &&
      b[k] &&
      typeof a[k] === "object" &&
      typeof b[k] === "object" &&
      JSON.stringify(a[k]) === JSON.stringify(b[k])
    )
      continue;
    return false;
  }
  return true;
}
