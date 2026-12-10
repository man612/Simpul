// Three-way merge by record ID. Never silently overwrite competing edits.
const canonical = (v) =>
  v === undefined
    ? 'undefined'
    : v === null || typeof v !== 'object'
      ? JSON.stringify(v)
      : Array.isArray(v)
        ? '[' + v.map(canonical).join(',') + ']'
        : '{' +
          Object.keys(v)
            .sort()
            .map((k) => JSON.stringify(k) + ':' + canonical(v[k]))
            .join(',') +
          '}';
// Workspace records are JSON-compatible; compare their structure without allocating
// complete canonical strings. Undefined is also used as a missing-field sentinel.
export function equal(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object')
    return canonical(a) === canonical(b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return canonical(a) === canonical(b);
    for (let i = 0; i < a.length; i++) {
      if (!(i in a) || !(i in b)) return canonical(a) === canonical(b);
      if (!equal(a[i], b[i])) return false;
    }
    return true;
  }
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]));
}
const own = (record, key) => (Object.hasOwn(record, key) ? record[key] : undefined);
export function mergeRecords(base, local, remote) {
  const b = new Map((base || []).map((r) => [r.id, r])),
    l = new Map(local.map((r) => [r.id, r])),
    r = new Map(remote.map((r) => [r.id, r])),
    out = [],
    conflicts = [];
  for (const id of new Set([...r.keys(), ...l.keys(), ...b.keys()])) {
    const old = b.get(id),
      mine = l.get(id),
      theirs = r.get(id);
    let chosen;
    if (equal(mine, theirs)) chosen = mine;
    else if (base === null) {
      if (!mine) chosen = theirs;
      else if (!theirs) chosen = mine;
      else {
        chosen = mine;
        conflicts.push({ id, local: mine, remote: theirs, reason: 'Data lama tanpa versi dasar' });
      }
    } else if (equal(mine, old)) chosen = theirs;
    else if (equal(theirs, old)) chosen = mine;
    else if (mine && theirs && old) {
      const fields = Object.create(null),
        result = Object.create(null);
      for (const k of new Set([
        ...Object.keys(old),
        ...Object.keys(mine),
        ...Object.keys(theirs),
      ])) {
        if (k === 'updatedAt') {
          const stamp = [mine[k], theirs[k]].filter(Boolean).sort().at(-1);
          if (stamp) result[k] = stamp;
          continue;
        }
        const a = own(old, k),
          x = own(mine, k),
          y = own(theirs, k);
        if (equal(x, y) || equal(y, a)) {
          if (x !== undefined) result[k] = x;
        } else if (equal(x, a)) {
          if (y !== undefined) result[k] = y;
        } else {
          fields[k] = { local: x, remote: y };
          if (x !== undefined) result[k] = x;
        }
      }
      chosen = { ...result };
      if (Object.keys(fields).length)
        conflicts.push({
          id,
          local: mine,
          remote: theirs,
          merged: chosen,
          fields: { ...fields },
          reason: 'Kolom yang sama diubah di dua tempat',
        });
    } else {
      chosen = mine;
      conflicts.push({
        id,
        local: mine ?? null,
        remote: theirs ?? null,
        reason: 'Perubahan bertabrakan dengan penghapusan',
      });
    }
    if (chosen) out.push(chosen);
  }
  return { data: out, conflicts };
}
export function resolveRecord(data, conflict, choice) {
  let chosen = choice === 'local' ? conflict.local : conflict.remote;
  if (conflict.fields && conflict.merged) {
    chosen = { ...conflict.merged };
    for (const [key, v] of Object.entries(conflict.fields)) {
      if (v[choice] === undefined) delete chosen[key];
      else
        Object.defineProperty(chosen, key, {
          value: v[choice],
          enumerable: true,
          configurable: true,
          writable: true,
        });
    }
  }
  return [...data.filter((r) => r.id !== conflict.id), ...(chosen ? [chosen] : [])];
}
