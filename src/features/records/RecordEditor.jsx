import React, { useState, useLayoutEffect, useMemo, useCallback, useRef } from 'react';
import * as I from 'lucide-react';
import { Button } from '../../components/ActionButton';
import { kindLabel } from '../../model';
import { fieldGroups, changeField, validate, warnings } from '../../form-logic';
import { TemplateBuilder } from '../../technical-controls';
import { Wiring } from '../wiring/Wiring';
import MSheet from '../../mobile/components/MSheet';
import { SheetFrame, SheetHeading, SheetCloseContext } from '../../SheetFrame';
import FormSection from './EditorFormSection.jsx';
import EditorBasics from './EditorBasics.jsx';
import EditorChecklist from './EditorChecklist.jsx';
import EditorAttachments from './EditorAttachments.jsx';
import { sameRecord } from './editor-draft.js';
import { equal } from '../../sync-merge.js';
import { useLocalEditorDraft } from './useLocalEditorDraft.js';
import { draftRecoveryDocument } from './draft-recovery.js';
import { exportFile } from '../../store.js';
export default function Editor({ open, value, data, close, save, saving, recovery, notify }) {
  const [draft, set] = useState(recovery?.value.draft || value),
    [working, setWorking] = useState(false),
    [ask, setAsk] = useState(false),
    [err, setErr] = useState(''),
    [attempted, setAttempted] = useState(false),
    [expanded, X] = useState({});
  useLayoutEffect(() => {
    if (open) {
      set(recovery?.value.draft || value);
      setAsk(false);
      setErr('');
      setAttempted(false);
      X({});
    }
  }, [open, value]);
  const [baseExisting] = useState(
    () => recovery?.value.existing ?? data.some((r) => r.id === value.id),
  );
  const workingRef = useRef(false);
  const journal = useLocalEditorDraft({
    open,
    base: value,
    draft,
    existing: baseExisting,
    recovery,
  });
  const stale = useMemo(
    () =>
      baseExisting
        ? !equal(
            data.find((r) => r.id === value.id),
            value,
          )
        : data.some((r) => r.id === value.id),
    [data, value, baseExisting],
  );
  const groups = useMemo(() => fieldGroups(draft, data), [draft, data]);
  const dirty = useMemo(() => !sameRecord(value, draft), [value, draft]);
  const errors = useMemo(() => (attempted ? validate(draft, data) : {}), [attempted, draft, data]);
  const change = useCallback(
    (k, v) => {
      if (!workingRef.current) set((d) => changeField(d, k, v, data));
    },
    [data],
  );
  const projects = useMemo(
    () => [
      { value: '', label: 'Tanpa proyek' },
      ...data.filter((r) => r.kind === 'project').map((r) => ({ value: r.id, label: r.name })),
    ],
    [data],
  );
  const existing = useMemo(() => data.some((r) => r.id === draft.id), [data, draft.id]);
  const notices = useMemo(() => warnings(draft, data), [draft, data]);
  const options = (a) => a.map((x) => ({ value: x, label: x }));
  const isExpanded = (g, i) => expanded[g.title] ?? i === 0;
  const all = groups.every(isExpanded);
  const request = () => {
    if (!saving && !workingRef.current) {
      if (dirty) setAsk(true);
      else void finishDraft(true);
    }
  };
  async function submit() {
    if (workingRef.current || stale) return;
    const next = validate(draft, data);
    setAttempted(true);
    setErr('');
    if (Object.keys(next).length) {
      setErr(Object.values(next)[0]);
      X((prev) => ({
        ...prev,
        ...Object.fromEntries(
          groups.filter((g) => g.fields.some((f) => next[f.key])).map((g) => [g.title, true]),
        ),
      }));
      requestAnimationFrame(() =>
        requestAnimationFrame(() =>
          document
            .querySelector('[data-m-sheet="open"].editor-sheet [data-field-error]')
            ?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
        ),
      );
      return;
    }
    workingRef.current = true;
    setWorking(true);
    try {
      // A draft-storage error must not prohibit a valid record save.
      await journal.flush(draft, true).catch((error) => {
        if (error.code === 'draft-conflict') throw error;
      });
      await save(draft, { base: value, existing: baseExisting, keepEditor: true });
      try {
        await journal.discard();
      } catch {
        notify?.('Data tersimpan; draf lama masih tersedia.');
      }
      close();
    } catch (error) {
      setErr(
        error.code === 'draft-conflict'
          ? 'Draf berubah di tab lain. Isian tetap tersedia; jangan menimpa draf lain.'
          : error.code === 'stale-editor' || error.code === 'stale-local-workspace'
            ? error.message
            : 'Gagal menyimpan ke perangkat. Coba lagi; isian masih tersedia.',
      );
    } finally {
      workingRef.current = false;
      setWorking(false);
    }
  }
  async function finishDraft(discard) {
    if (workingRef.current) return;
    workingRef.current = true;
    setWorking(true);
    try {
      if (discard) await journal.discard();
      else await journal.flush(draft, true);
      setAsk(false);
      close();
    } catch {
      setAsk(false);
      setErr('Draf belum berhasil disimpan atau dibuang. Isian tetap tersedia.');
    } finally {
      workingRef.current = false;
      setWorking(false);
    }
  }
  async function attach(e) {
    if (workingRef.current) return;
    workingRef.current = true;
    setWorking(true);
    try {
      const files = [...e.target.files];
      e.target.value = '';
      if (files.some((f) => f.size > 2 * 1024 * 1024)) {
        setErr('Batas 2 MB per lampiran untuk versi lokal.');
        return;
      }
      const next = await Promise.all(
        files.map(
          (f) =>
            new Promise((res, rej) => {
              const reader = new FileReader();
              reader.onload = () => res({ name: f.name, type: f.type, url: reader.result });
              reader.onerror = rej;
              reader.readAsDataURL(f);
            }),
        ),
      );
      set((d) => ({ ...d, attachments: [...(d.attachments || []), ...next] }));
      setErr('');
    } catch {
      setErr('Lampiran tidak dapat dibaca. Coba pilih ulang.');
    } finally {
      workingRef.current = false;
      setWorking(false);
    }
  }
  return (
    <>
      <MSheet
        open={open}
        onClose={request}
        ariaLabel="Sunting data"
        className="ds-framed editor-sheet"
        form
      >
        <SheetCloseContext.Provider value={request}>
          <SheetFrame
            header={
              <SheetHeading
                title={
                  value.name
                    ? 'Sunting ' + kindLabel(value.kind)
                    : 'Tambah ' + kindLabel(value.kind)
                }
                subtitle="Isi yang diketahui, lengkapi detail kapan saja"
              />
            }
            footer={
              <>
                <Button
                  disabled={working || saving || stale || (!dirty && existing)}
                  onClick={submit}
                >
                  {saving ? 'Menyimpan…' : 'Simpan data'}
                </Button>
                <small className="editor-footer-info" role="status">
                  {
                    {
                      idle: 'Nama / kode wajib diisi',
                      pending: 'Draf belum tersimpan',
                      saving: 'Menyimpan draf lokal…',
                      stored: 'Draf tersimpan lokal · belum menjadi data',
                      error: 'Draf gagal tersimpan · jangan tutup',
                      conflict: 'Draf berubah di tab lain · jangan timpa',
                    }[journal.status]
                  }
                </small>
                {stale && (
                  <small className="form-error" role="alert">
                    Data asli berubah atau dihapus. Draf dipertahankan; salin isian yang diperlukan
                    ke data terbaru.
                  </small>
                )}
              </>
            }
          >
            <EditorBasics
              draft={draft}
              errors={errors}
              change={change}
              projects={projects}
              options={options}
            />
            <div className="form-section-toolbar">
              <small>Detail teknis · {groups.length} bagian</small>
              <button
                type="button"
                onClick={() => X(Object.fromEntries(groups.map((g) => [g.title, !all])))}
              >
                {all ? 'Tutup semua' : 'Buka semua'}
              </button>
            </div>
            {groups.map((g, i) => (
              <FormSection
                key={g.title}
                group={g}
                draft={draft}
                data={data}
                change={change}
                errors={errors}
                index={i}
                expanded={isExpanded(g, i)}
                onToggle={() => X((prev) => ({ ...prev, [g.title]: !isExpanded(g, i) }))}
              />
            ))}
            {notices.map((w) => (
              <div className="form-hint" key={w}>
                <I.Info size={16} />
                <span>{w}</span>
              </div>
            ))}
            {draft.kind === 'template' && (
              <TemplateBuilder
                value={draft.fieldDefs || []}
                onChange={(x) => change('fieldDefs', x)}
              />
            )}
            {draft.kind === 'wiring' && (
              <Wiring
                value={draft.wires || []}
                onChange={(x) => change('wires', x)}
                system={draft.system}
                connectorFamily={draft.connectorFamily}
              />
            )}
            <label className="fieldlabel editor-notes">
              Catatan / instruksi
              <textarea
                className="field"
                rows={4}
                value={draft.notes || ''}
                onChange={(e) => change('notes', e.target.value)}
                placeholder="Catat detail pekerjaan…"
              />
            </label>
            <EditorChecklist draft={draft} change={change} />
            <EditorAttachments draft={draft} change={change} attach={attach} />
            {(dirty || recovery) && (
              <Button
                secondary
                disabled={working}
                onClick={() => {
                  try {
                    exportFile(
                      'simpul-draf-pemulihan.json',
                      draftRecoveryDocument({
                        base: value,
                        draft,
                        existing: baseExisting,
                        updatedAt: new Date().toISOString(),
                      }),
                    );
                    notify?.('Ekspor draf diminta. Simpan file secara aman.');
                  } catch {
                    setErr('Ekspor draf gagal; isian tetap tersedia.');
                  }
                }}
              >
                Ekspor draf pemulihan
              </Button>
            )}
            {err && (
              <p className="form-error" role="alert">
                {err}
              </p>
            )}
          </SheetFrame>
        </SheetCloseContext.Provider>
      </MSheet>
      <MSheet open={open && ask} onClose={() => setAsk(false)} ariaLabel="Buang perubahan">
        <SheetCloseContext.Provider value={() => setAsk(false)}>
          <SheetFrame
            header={<SheetHeading title="Buang perubahan?" />}
            footer={
              <>
                <Button secondary disabled={working} onClick={() => setAsk(false)}>
                  Lanjut sunting
                </Button>
                <Button secondary disabled={working} onClick={() => finishDraft(false)}>
                  Simpan draf & tutup
                </Button>
                <Button danger disabled={working} onClick={() => finishDraft(true)}>
                  Buang
                </Button>
              </>
            }
          >
            <p>
              Draf lokal bukan data yang telah disimpan ke ruang kerja. Simpan draf untuk
              melanjutkan nanti atau buang secara eksplisit.
            </p>
          </SheetFrame>
        </SheetCloseContext.Provider>
      </MSheet>
    </>
  );
}
