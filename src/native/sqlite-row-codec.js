// SQLite rehearsal: explicitly preserve missing/undefined fields in conflict
// records. Reject unsupported values instead of silently JSON-coercing them.
export const maxRowBytes = 256 * 1024;
const bad = () => {
  throw new Error('Invalid SQLite record payload');
};
function pack(value) {
  if (value === undefined) return ['u'];
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0))
  )
    return ['v', value];
  if (Array.isArray(value)) {
    if (
      Object.keys(value).length !== value.length ||
      Array.from({ length: value.length }, (_, i) => i).some((i) => !Object.hasOwn(value, i))
    )
      bad();
    return ['a', value.map(pack)];
  }
  if (
    value &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  ) {
    return ['o', Object.entries(value).map(([key, item]) => [key, pack(item)])];
  }
  return bad();
}
function unpack(node, reference) {
  if (!Array.isArray(node)) return bad();
  const [tag, value] = node;
  if (tag === 'u' && node.length === 1) return undefined;
  if (tag === 'f' && reference) return reference(node);
  if (node.length !== 2) return bad();
  if (
    tag === 'v' &&
    (value === null ||
      typeof value === 'boolean' ||
      typeof value === 'string' ||
      (typeof value === 'number' && Number.isFinite(value)))
  )
    return value;
  if (tag === 'a' && Array.isArray(value)) return value.map((item) => unpack(item, reference));
  if (tag === 'o' && Array.isArray(value)) {
    const keys = new Set();
    return Object.fromEntries(
      value.map((pair) => {
        if (
          !Array.isArray(pair) ||
          pair.length !== 2 ||
          typeof pair[0] !== 'string' ||
          keys.has(pair[0])
        )
          return bad();
        keys.add(pair[0]);
        return [pair[0], unpack(pair[1], reference)];
      }),
    );
  }
  return bad();
}
function checkSize(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > maxRowBytes)
    throw new Error('SQLite rehearsal row exceeds size limit');
}
export { pack as packRow, unpack as unpackRow };
export function serializePackedRow(packed) {
  const text = JSON.stringify(packed);
  checkSize(text);
  return text;
}
export function parsePackedRow(text) {
  checkSize(text);
  return JSON.parse(text);
}
export function encodeRow(value) {
  return serializePackedRow(pack(value));
}
export function decodeRow(text) {
  return unpack(parsePackedRow(text));
}
