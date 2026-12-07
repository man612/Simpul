import React, { useCallback, useEffect, useRef, useState } from 'react';
import App from '../app/App.jsx';
import { openRecordWorkspace } from './record-store.js';
import { freezeLegacyWorkspace, getRemote, resumeLegacyWorkspace } from '../store.js';
import { AttachmentImageContext } from '../features/records/AttachmentImage.jsx';
import { Thumbnail } from './Thumbnail.jsx';
import { syncRecords } from './session.js';

const empty = { ready: false, data: [], dirty: false, conflicts: [] };

function RecordSyncWorkspace({ notify, children }) {
  const [ws, setWorkspace] = useState(empty);
  const [status, setStatus] = useState('Memuat data…');
  const [saving, setSaving] = useState(false);
  const runtime = useRef(null);

  const sync = useCallback(() => {
    const current = runtime.current;
    if (!current?.store) return;
    if (current.running) {
      current.pending = true;
      return current.running;
    }
    clearTimeout(current.timer);
    const publish = async () => {
      const view = await current.store.view();
      if (runtime.current === current) setWorkspace(view);
      return view;
    };

    current.running = (async () => {
      try {
        setStatus('Menyinkronkan…');
        await syncRecords(current.store, undefined, freezeLegacyWorkspace);
        const view = await publish();
        current.failures = 0;
        if (runtime.current === current) {
          setStatus(view.conflicts.length ? 'Konflik perlu diperiksa'
            : view.dirty ? 'Tersimpan lokal · menunggu sinkronisasi' : 'Tersinkron');
        }
      } catch (error) {
        if (runtime.current !== current) return;
        try {
          const view = await publish();
          if (!view.ready) setStatus('Ruang kerja belum tersedia · menunggu server');
          else if (error.message === 'workspace-in-legacy-mode') setStatus('Server beralih · cadangkan perubahan lokal');
          else if (view.conflicts.length) setStatus('Konflik perlu diperiksa');
          else if (error.status === 413) setStatus('Lampiran terlalu besar — data tetap lokal');
          else setStatus('Tersimpan lokal · menunggu server');
        } catch {
          if (runtime.current === current) setStatus('Penyimpanan lokal tidak tersedia');
        }
        current.failures++;
      } finally {
        current.running = null;
        if (runtime.current === current) {
          if (current.failures) {
            current.timer = setTimeout(sync, Math.min(1500 * 2 ** current.failures, 30000));
          } else if (current.pending) {
            current.pending = false;
            current.timer = setTimeout(sync, 0);
          }
        } else current.store.close();
      }
    })();
    return current.running;
  }, []);

  useEffect(() => {
    const current = { store: null, running: null, timer: null, pending: false, failures: 0 };
    runtime.current = current;
    void (async () => {
      try {
        const store = await openRecordWorkspace();
        if (runtime.current !== current) {
          store.close();
          return;
        }
        current.store = store;
        const view = await store.view();
        if (runtime.current !== current) return;
        setWorkspace(view);
        void sync();
      } catch {
        if (runtime.current === current) setStatus('Penyimpanan lokal tidak tersedia');
      }
    })();
    const reconnect = () => { void sync(); };
    window.addEventListener('online', reconnect);
    window.addEventListener('focus', reconnect);
    return () => {
      runtime.current = null;
      clearTimeout(current.timer);
      if (!current.running) current.store?.close();
      window.removeEventListener('online', reconnect);
      window.removeEventListener('focus', reconnect);
    };
  }, [sync]);

  async function saveLocally(run) {
    const current = runtime.current;
    if (!current?.store) throw new Error('Ruang kerja belum siap.');
    setSaving(true);
    try {
      await run(current.store);
      const view = await current.store.view();
      if (runtime.current !== current) return true;
      setWorkspace(view);
      setStatus(view.conflicts.length ? 'Konflik perlu diperiksa' : 'Tersimpan di perangkat');
      clearTimeout(current.timer);
      current.timer = setTimeout(sync, 350);
      return true;
    } catch (error) {
      notify(error.message || 'Gagal menyimpan ke perangkat.');
      throw error;
    } finally {
      if (runtime.current === current) setSaving(false);
    }
  }

  return children({
    ws,
    ready: ws.ready,
    status,
    saving,
    sync,
    mutate: fn => saveLocally(store => store.mutate(fn)),
    resolve: (id, choice) => saveLocally(store => store.resolve(id, choice)),
  });
}

export async function finishBrowserRollback(sourceHash) {
  const store = await openRecordWorkspace();
  try {
    const result = await store.freezeRollback(sourceHash);
    if (result === 'blocked') return false;
    await resumeLegacyWorkspace(await getRemote(), result === 'reconciled');
    return true;
  } finally {
    store.close();
  }
}

export default function RecordSyncApp() {
  return <AttachmentImageContext.Provider value={Thumbnail}><App Workspace={RecordSyncWorkspace} /></AttachmentImageContext.Provider>;
}
