import React, { useEffect, useState } from 'react';
import MSheet from '../../mobile/components/MSheet';
import { SheetFrame, SheetHeading, SheetCloseContext } from '../../SheetFrame';
import { Button } from '../../components/ActionButton';
import { kindLabel } from '../../model';
import { localDrafts } from './local-editor-drafts.js';
import { draftRecoveryDocument } from './draft-recovery.js';
import { exportFile } from '../../store.js';

export default function LocalDraftPanel({ open, close, resume }) {
  const [rows, setRows] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setRows(null);
    setError('');
    localDrafts.list().then(
      (rows) => {
        if (active) setRows(rows);
      },
      () => {
        if (active) setError('Draf lokal tidak dapat dibaca.');
      },
    );
    return () => {
      active = false;
    };
  }, [open]);
  async function pick(key, download = false) {
    setBusy(true);
    setError('');
    try {
      const entry = await localDrafts.read(key);
      if (!entry) throw new Error('Draf sudah tidak tersedia.');
      if (download) exportFile('simpul-draf-pemulihan.json', draftRecoveryDocument(entry.value));
      else resume(entry);
    } catch (error) {
      setError(error.message || 'Draf tidak dapat dibuka.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <MSheet open={open} onClose={close} ariaLabel="Draf lokal" className="ds-framed">
      <SheetCloseContext.Provider value={close}>
        <SheetFrame
          header={
            <SheetHeading
              title="Draf lokal"
              subtitle="Belum menjadi data ruang kerja dan belum dikirim ke server."
            />
          }
        >
          {rows === null && !error && <p role="status">Memuat draf…</p>}
          {rows?.length === 0 && <p>Belum ada draf tersimpan.</p>}
          {rows?.map((row) => (
            <div className="surface" key={row.key}>
              {row.invalid ? (
                <p>Draf tidak valid · dipertahankan untuk pemeriksaan.</p>
              ) : (
                <>
                  <b>{row.name || 'Tanpa nama'}</b>
                  <small>
                    {kindLabel(row.kind)} ·{' '}
                    {row.updatedAt
                      ? new Date(row.updatedAt).toLocaleString('id-ID')
                      : 'Waktu tidak diketahui'}
                  </small>
                  <Button secondary disabled={busy} onClick={() => pick(row.key)}>
                    Lanjutkan draf
                  </Button>
                  <Button secondary disabled={busy} onClick={() => pick(row.key, true)}>
                    Ekspor draf pemulihan
                  </Button>
                </>
              )}
            </div>
          ))}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
        </SheetFrame>
      </SheetCloseContext.Provider>
    </MSheet>
  );
}
