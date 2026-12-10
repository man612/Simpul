import { openDB } from 'idb';
const database = openDB('simpul-fieldbook', 1, {
  upgrade(db) {
    db.createObjectStore('kv');
  },
});
const tokenKey = 'workspace-write-token';
function stale() {
  return Object.assign(new Error('Tab lain memperbarui data. Simpan draf lalu muat ulang.'), {
    code: 'stale-local-workspace',
  });
}
export async function load() {
  const tx = (await database).transaction('kv', 'readonly');
  const snapshot = await tx.store.get('workspace');
  const token = (await tx.store.get(tokenKey)) ?? null;
  await tx.done;
  return { snapshot, token };
}
export async function assertLocalToken(expected) {
  const current = (await (await database).get('kv', tokenKey)) ?? null;
  if (current !== expected) throw stale();
}
export async function persist(value, expected) {
  const tx = (await database).transaction('kv', 'readwrite');
  try {
    if (await tx.store.get('record-cutover')) {
      throw new Error('Ruang kerja lama sedang dibekukan untuk peralihan.');
    }
    const current = (await tx.store.get(tokenKey)) ?? null;
    if (current !== expected) throw stale();
    const token = crypto.randomUUID();
    // Both keys commit together, or neither does.
    await tx.store.put(value, 'workspace');
    await tx.store.put(token, tokenKey);
    await tx.done;
    return token;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      /* Already completed/aborted. */
    }
    await tx.done.catch(() => {});
    throw error;
  }
}

export async function freezeLegacyWorkspace() {
  const tx = (await database).transaction('kv', 'readwrite');
  const existing = await tx.store.get('record-cutover');
  const snapshot = existing ? existing.snapshot : ((await tx.store.get('workspace')) ?? null);
  if (!existing) await tx.store.put({ snapshot }, 'record-cutover');
  await tx.done;
  return snapshot;
}

export async function resumeLegacyWorkspace(remote, reconciled) {
  const tx = (await database).transaction('kv', 'readwrite');
  const [frozen, current] = await Promise.all([
    tx.store.get('record-cutover'),
    tx.store.get('workspace'),
  ]);
  if (!frozen) {
    await tx.done;
    return;
  }
  if (JSON.stringify(current ?? null) !== JSON.stringify(frozen.snapshot)) {
    await tx.done;
    throw new Error(
      'Data lokal lama berubah saat peralihan. Cadangkan dan periksa sebelum beralih.',
    );
  }
  if (reconciled) {
    await tx.store.put(
      {
        data: remote.data,
        base: remote.data,
        revision: remote.revision,
        dirty: false,
        conflicts: [],
      },
      'workspace',
    );
  }
  // Fence handles opened before rollback, including an unchanged legacy snapshot.
  await tx.store.put(crypto.randomUUID(), tokenKey);
  await tx.store.delete('record-cutover');
  await tx.done;
}
async function request(path, opts = {}) {
  const r = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(12000), ...opts });
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw Object.assign(Error(body.error || 'Server tidak tersedia'), { code: r.status });
  }
  return r.json();
}
export const getRemote = () => request('/api/workspace');
export const pushRemote = (revision, data) =>
  request('/api/workspace', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision, data }),
  });
export function exportFile(name, content, type = 'application/json') {
  const u = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
