import { useState, useRef, useEffect, useCallback } from 'react';
import { load, persist, getRemote, pushRemote, assertLocalToken } from './store';
import { mergeRecords, equal, resolveRecord } from './sync-merge';
const blank = { data: [], base: [], revision: 0, dirty: false, conflicts: [] };
function normalize(v) {
  if (!v) return blank;
  return { ...v, base: v.base ?? (v.dirty ? null : v.data), conflicts: v.conflicts || [] };
}
export function useWorkspace(notify) {
  const [ws, setWs] = useState(blank),
    [ready, setReady] = useState(false),
    [status, setStatus] = useState('Memuat data…'),
    [saving, setSaving] = useState(false);
  const ref = useRef(blank),
    queue = useRef(Promise.resolve()),
    busy = useRef(false),
    readyRef = useRef(false),
    retry = useRef(0),
    retryTimer = useRef(null),
    mounted = useRef(true),
    syncPending = useRef(false);
  const token = useRef(null),
    stale = useRef(false);
  const staleMessage = 'Tab lain memperbarui data · simpan draf lalu muat ulang';
  function markStale(error) {
    if (error.code !== 'stale-local-workspace') return false;
    stale.current = true;
    clearTimeout(retryTimer.current);
    setStatus(staleMessage);
    return true;
  }
  async function ensureCurrent() {
    if (stale.current) throw Object.assign(Error(staleMessage), { code: 'stale-local-workspace' });
    try {
      await assertLocalToken(token.current);
    } catch (error) {
      markStale(error);
      throw error;
    }
  }
  const lock = (fn) => {
    const job = queue.current.catch(() => {}).then(fn);
    queue.current = job.catch(() => {});
    return job;
  };
  async function commit(next) {
    if (stale.current) throw Object.assign(Error(staleMessage), { code: 'stale-local-workspace' });
    try {
      token.current = await persist(next, token.current);
    } catch (error) {
      markStale(error);
      throw error;
    }
    ref.current = next;
    setWs(next);
  }
  const clean = (r) => ({
    data: r.data,
    base: r.data,
    revision: r.revision,
    dirty: false,
    conflicts: [],
  });
  async function sync() {
    if (!readyRef.current || stale.current) return;
    if (busy.current) {
      syncPending.current = true;
      return;
    }
    if (ref.current.conflicts.length) {
      setStatus('Konflik perlu diperiksa');
      return;
    }
    busy.current = true;
    syncPending.current = false;
    let failed = false;
    clearTimeout(retryTimer.current);
    setStatus('Menyinkronkan…');
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        await lock(ensureCurrent);
        const remote = await getRemote();
        const prepared = await lock(async () => {
          await ensureCurrent();
          const cur = ref.current;
          if (!cur.dirty) {
            if (
              cur.revision !== remote.revision ||
              cur.base === null ||
              cur.data.length !== remote.data.length
            )
              await commit(clean(remote));
            return null;
          }
          const merged =
            cur.base === null && cur.revision === remote.revision
              ? { data: cur.data, conflicts: [] }
              : mergeRecords(cur.base, cur.data, remote.data);
          const next = {
            ...cur,
            ...merged,
            base: remote.data,
            revision: remote.revision,
            dirty: !equal(merged.data, remote.data) || merged.conflicts.length > 0,
          };
          await commit(next);
          return next;
        });
        if (!prepared) {
          setStatus('Tersinkron');
          retry.current = 0;
          return;
        }
        if (prepared.conflicts.length) {
          setStatus('Konflik perlu diperiksa');
          return;
        }
        if (!prepared.dirty) {
          setStatus('Tersinkron');
          retry.current = 0;
          return;
        }
        await lock(ensureCurrent);
        let pushed;
        try {
          pushed = await pushRemote(prepared.revision, prepared.data);
        } catch (e) {
          if (e.code === 409) continue;
          throw e;
        }
        await lock(async () => {
          const cur = ref.current;
          const next =
            cur === prepared
              ? clean(pushed)
              : {
                  ...cur,
                  base: pushed.data,
                  revision: pushed.revision,
                  dirty: !equal(cur.data, pushed.data),
                };
          await commit(next);
        });
        if (!ref.current.dirty) {
          setStatus('Tersinkron');
          retry.current = 0;
          return;
        }
      }
      throw Error('Server sedang berubah; sinkronisasi akan dicoba lagi');
    } catch (e) {
      failed = true;
      if (markStale(e) || stale.current) return;
      setStatus(
        e.code === 413
          ? 'Lampiran terlalu besar — data tetap lokal'
          : 'Tersimpan lokal · menunggu server',
      );
      retry.current++;
      retryTimer.current = setTimeout(
        sync,
        Math.min(30000, 1500 * 2 ** Math.min(retry.current, 4)),
      );
    } finally {
      busy.current = false;
      const again = syncPending.current;
      syncPending.current = false;
      if (again && !failed && mounted.current && !ref.current.conflicts.length)
        queueMicrotask(() => {
          if (mounted.current) void sync();
        });
    }
  }
  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    (async () => {
      try {
        const loaded = await load();
        let local = normalize(loaded.snapshot);
        if (cancelled) return;
        token.current = loaded.token;
        stale.current = false;
        ref.current = local;
        setWs(local);
        readyRef.current = true;
        setReady(true);
        setStatus(local.dirty ? 'Perubahan tersimpan lokal' : 'Memuat server…');
        await sync();
      } catch (e) {
        if (!cancelled) {
          setStatus('Penyimpanan lokal tidak tersedia');
          notify('Tidak dapat membuka penyimpanan lokal. Periksa izin atau ruang browser.');
        }
      }
    })();
    const on = () => sync();
    window.addEventListener('online', on);
    window.addEventListener('focus', on);
    return () => {
      cancelled = true;
      mounted.current = false;
      clearTimeout(retryTimer.current);
      window.removeEventListener('online', on);
      window.removeEventListener('focus', on);
    };
  }, []);
  useEffect(() => {
    if (!ready || !ws.dirty || ws.conflicts.length) return;
    const t = setTimeout(sync, 600);
    return () => clearTimeout(t);
  }, [ws, ready]);
  async function mutate(fn) {
    if (!readyRef.current) throw Error('Penyimpanan belum siap');
    setSaving(true);
    try {
      await lock(async () => {
        await ensureCurrent();
        const cur = ref.current;
        const data = fn(cur.data);
        await commit({ ...cur, data, dirty: true });
        setStatus(
          cur.conflicts.length
            ? 'Konflik perlu diperiksa'
            : 'Tersimpan lokal · menunggu sinkronisasi',
        );
      });
      return true;
    } catch (e) {
      notify(markStale(e) ? staleMessage : 'Gagal menyimpan ke perangkat. Data belum disimpan.');
      throw e;
    } finally {
      setSaving(false);
    }
  }
  async function resolve(id, choice) {
    await lock(async () => {
      await ensureCurrent();
      const cur = ref.current,
        c = cur.conflicts.find((x) => x.id === id);
      if (!c) return;
      await commit({
        ...cur,
        data: resolveRecord(cur.data, c, choice),
        conflicts: cur.conflicts.filter((x) => x.id !== id),
        dirty: true,
      });
    });
    setStatus('Perubahan tersimpan lokal');
    if (!ref.current.conflicts.length) void sync();
  }
  return { ws, ready, status, saving, mutate, sync, resolve };
}
